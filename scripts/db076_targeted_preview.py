"""DB076: create an offline, unapproved targeted recovery preview.
Run from repository root: python -m scripts.db076_targeted_preview --preview "$DB076_PREVIEW"
Does not overwrite the DB070 release or publish data.
"""
import argparse
import copy
import hashlib
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATASET = 'foodremedy_release_v1.1.json'
UNKNOWN = ['Unknown']
FIELDS = ('allergens', 'allergensDetected', 'riskTags')


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write(path, data):
    path.write_bytes((json.dumps(data, ensure_ascii=False, sort_keys=True, indent=2) + '\n').encode('utf-8'))


def index(records):
    result = {r['barcode']: r for r in records}
    if len(result) != len(records):
        raise ValueError('Duplicate barcodes')
    return result


def is_unknown(row):
    return row.get('allergens') == UNKNOWN and row.get('allergensDetected') == UNKNOWN


def missing_trace(value):
    return value is None or (isinstance(value, str) and not value.strip())


def build(original, preview, audit, review):
    before, after = index(original), index(preview)
    audits, reviews = index(audit), index(review['records'])
    affected = {b for b, r in before.items() if is_unknown(r)}
    if len(original) != 5000 or len(affected) != 945 or len(reviews) != 55:
        raise ValueError('Unexpected DB076 input counts; review the source version')
    if list(before) != list(after) or set(audits) != affected or not set(reviews) <= affected:
        raise ValueError('Preview or audit identity mismatch')
    if any(r.get('allergens') != r.get('allergensDetected') for r in original + preview):
        raise ValueError('Allergen compatibility fields disagree')
    counts = Counter()
    output, decisions = [], []
    for old in original:
        b = old['barcode']
        new = after[b]
        row = copy.deepcopy(old)
        if b not in affected:
            output.append(row)
            continue
        item = reviews.get(b, {})
        proposed = item.get('direct_evidence_candidate', [])
        reason = item.get('reason') or audits[b]['reason']
        status = 'Unresolved'
        if item.get('review_status') == 'direct_evidence':
            if not proposed or any(not isinstance(v, str) or not v.strip() or v.strip().lower() in {'unknown', 'none'} for v in proposed):
                reason = 'Invalid reviewed proposal'
            elif item.get('productName') != old.get('productName') or new.get('productName') != old.get('productName'):
                reason = 'Product identity differs from review'
            elif sorted(set(proposed)) != sorted(set(new.get('allergens', []))):
                reason = 'Review and regenerated detector disagree'
            elif any(not missing_trace(old.get(k)) for k in ('traces', 'tracesFromIngredients')):
                reason = 'Trace declaration present: incomplete-data caution requires additional consumer review'
            elif any(old.get(k) != new.get(k) for k in ('ingredients', 'ingredientsText', 'traces', 'tracesFromIngredients')):
                reason = 'Source evidence changed between releases'
            elif old.get('dietTags') != [] or not isinstance(old.get('riskTags'), list):
                reason = 'Unexpected existing dietary or risk tags'
            else:
                status = 'Proposed positive-evidence recovery (not approved)'
                row['allergens'] = sorted(set(proposed))
                row['allergensDetected'] = list(row['allergens'])
                row['riskTags'] = sorted(set(old['riskTags']) | {'contains_allergens'})
                # Deliberately preserve missing traces and empty dietTags. Never
                # infer negative allergen declarations or new dietary suitability.
        counts[status] += 1
        decisions.append({'barcode': b, 'productName': old.get('productName'),
                          'original': old['allergens'], 'preview': row['allergens'],
                          'status': status, 'reason': reason,
                          'review_status': item.get('review_status', 'not_selected'),
                          'source_files': item.get('source_files', [s['file'] for s in audits[b].get('sources', [])]),
                          'release_approved': False})
        output.append(row)
    # Assert strict scope: no unrelated record or field can change.
    for old, new in zip(original, output):
        changed = {k for k in old.keys() | new.keys() if old.get(k) != new.get(k)}
        if changed:
            assert is_unknown(old) and changed <= set(FIELDS)
            assert new['allergens'] == new['allergensDetected']
            assert new['dietTags'] == [] and missing_trace(new.get('traces'))
            assert set(old['riskTags']) <= set(new['riskTags'])
    assert sum(counts.values()) == len(affected)
    return output, decisions, counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--preview', required=True, type=Path, help='DB070 temporary release directory')
    parser.add_argument('--output-dir', required=True, type=Path, help='New directory outside the official release')
    args = parser.parse_args()
    original = ROOT / 'database/Release/v1.1' / DATASET
    preview = args.preview / DATASET
    reports = ROOT / 'database/Reports/DB076'
    audit = reports / 'allergen_recovery_audit.json'
    review = reports / 'DB076_candidate_review.json'
    output = args.output_dir.resolve()
    release_root = (ROOT / 'database/Release').resolve()
    if output == release_root or release_root in output.parents:
        raise ValueError('Refusing to write inside official releases')
    inputs = {k: digest(p) for k, p in [('original_dataset', original), ('db070_preview', preview), ('audit', audit), ('candidate_review', review)]}
    records, decisions, counts = build(read(original), read(preview), read(audit), read(review))
    output.mkdir(parents=True, exist_ok=False)
    dataset = output / 'db076_targeted_preview.json'
    decision_file = output / 'db076_decisions.json'
    write(dataset, records)
    write(decision_file, decisions)
    recovered = sum(d['original'] != d['preview'] for d in decisions)
    write(output / 'db076_preview_manifest.json', {
        'ticket': 'DB076', 'status': 'OFFLINE_PREVIEW_NOT_APPROVED',
        'production_release_approved': False, 'production_seeded': False,
        'input_sha256': inputs, 'records': len(records), 'affected_records': len(decisions),
        'proposed_recoveries': recovered, 'unresolved': len(decisions) - recovered,
        'previously_known_records_changed': 0, 'diet_tags_changed': 0,
        'dataset_sha256': digest(dataset), 'decisions_sha256': digest(decision_file),
        'limitations': ['Positive evidence only; not verified against current product labels.',
                        'Missing trace information remains incomplete.',
                        'Not a regenerated DB070 release; do not seed or deploy.']})
    names = sorted(p.name for p in output.iterdir() if p.is_file())
    (output / 'SHA256SUMS').write_bytes(''.join(f'{digest(output / n)}  {n}\n' for n in names).encode('utf-8'))
    print('===== DB076 TARGETED PREVIEW =====')
    print('Total records:', len(records))
    print('Affected records:', len(decisions))
    print('Proposed recoveries:', recovered)
    print('Remaining Unknown:', len(decisions) - recovered)
    print('Previously known records changed: 0')
    print('Diet tags changed: 0')
    print('Output:', output)
    print('Original release unchanged. Preview not approved for production.')


if __name__ == '__main__':
    main()
