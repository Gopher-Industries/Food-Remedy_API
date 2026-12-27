# DB078 – Secret-Scanning False Positives

## Overview

DB078 addresses 47 pre-existing secret-scanning findings
on the main branch that cause CI checks to fail on new
pull requests.

The objective is to investigate existing findings, suppress
justified false positives, and escalate potential credentials
without weakening the existing BE024 security controls.

## Initial Scan Results

- Scanner: Gitleaks 8.30.1
- Python: 3.11.9
- Scan target: origin/main
- Main commit: 01d5516c12b018c143e59c7a91d1682d52ca016e
- Scan status: BLOCKED
- Total findings: 47
- Coverage gaps: 162
- Synthetic credential probe: PASS

### Finding Breakdown

| Category                   | Findings | Classification                                       |
| -------------------------- | -------: | ---------------------------------------------------- |
| Nutrient table definitions |       12 | Verified false positives; approval pending           |
| Database seed datasets     |       24 | Probable false positives; exact verification pending |
| Google/Firebase API keys   |        9 | Requires service-owner review                        |
| hCaptcha site key          |        2 | Likely public configuration; owner review pending    |
| Total                      |       47 |                                                      |

Finding counts include repeated detections across history
patches, reachable blobs and the selected committed tree.

## Nutrient Table False Positives

Affected file:

`mobile-app/services/utils/nutrimentsTable.ts`

The generic-api-key rule incorrectly identifies nutritional
field definitions as potential credentials.

Affected lines: 12, 15, 16 and 18.

The original Git blob was independently scanned and reproduced
four detections. Inspection confirmed that the affected lines
contain ordinary nutritional field identifiers rather than
authentication credentials.

The same content was detected across three scanning scopes,
resulting in 12 finding records.

Technical classification: False positive.

Formal disposition: Pending reviewer approval.

## Database Seed Dataset Findings

Six JSON seed files under database/seeding produced 24
detection records.

Independent testing reproduced eight detections across
the six files. Isolated tests also reproduced the scanner's
behaviour using ordinary food ingredient pairs.

Historical and current blob identities were compared and
confirmed to match for the affected datasets.

The evidence strongly suggests false positives caused by
ingredient names and adjacent JSON values.

Exact mapping of every detection to the verified benign
ingredient pairs remains pending.

No blanket dataset exclusions are recommended.

## Google/Firebase API Key Findings

Nine detection records correspond to two distinct
Google API-key-shaped values.

Affected paths:

- mobile-app/config/firebaseConfig.ts
- mobile-app/.gitignore

One value remains present in the selected main tree.
The other was identified in historical repository content.

These findings require authorised service-owner review
to establish their intended usage, restrictions and
whether rotation or revocation is necessary.

No credentials were tested against external services,
rotated or revoked during this investigation.

## hCaptcha Findings

Two historical detection records reference the
HCAPTCHA_SITE_KEY variable in:

`mobile-app/config/captchaConfig.ts`

The variable appears to represent public client-side
configuration rather than a private server-side secret.

Final classification requires service-owner confirmation.

## Coverage Gaps

| Category            | Count |
| ------------------- | ----: |
| PDF                 |   155 |
| DOCX                |     2 |
| XLSX                |     1 |
| ZIP                 |     1 |
| Scanner diagnostics |     3 |
| Total               |   162 |

Binary and container findings require separate review.
Scanner diagnostics also require private investigation.

These coverage gaps must not be silently excluded.

## Proposed Remediation

- Retain the existing default Gitleaks detection rules.
- Preserve the original finding records and IDs.
- Use narrowly scoped, reviewer-approved dispositions.
- Avoid blanket file, directory or historical exclusions.
- Ensure newly introduced credentials remain detectable.
- Escalate unresolved credential findings to authorised owners.
- Preserve the existing synthetic credential rejection test.

## Validation

| Test                                 | Result  |
| ------------------------------------ | ------- |
| Gitleaks execution                   | PASS    |
| Synthetic credential rejection       | PASS    |
| Nutrient false-positive reproduction | PASS    |
| Dataset pattern reproduction         | PASS    |
| Exact dataset finding verification   | PENDING |
| Suppression regression testing       | PENDING |
| Service-owner verification           | PENDING |
| Hosted CI validation                 | PENDING |

## Current Status

Investigation: In progress.

False-positive remediation: Pending implementation and review.

Credential escalation: Required.

Security acceptance: BLOCKED.

DB078 does not replace the existing BE024 security
acceptance requirements. A reduction in false-positive
findings does not establish credential revocation or
complete repository security coverage.

## Proposed Nutrient Table Dispositions

Status: Pending reviewer approval.

These findings correspond to non-secret nutritional field identifiers.
No suppression has been activated.

| Scope | Line | Legacy ID | Occurrence ID |
|---|---:|---|---|
| history-patches | 12 | f07aa9d11082d52ccd0d | a4d84df8195ee230b421e18b6c08df84b77a8be3346995189d69714f858c840e |
| history-patches | 15 | 0ce50f7a82b9e1e6cb39 | 784edaa3ab2214ad264f66ae20b91b6b8ad947f29661ad1e26b3254c2a466381 |
| history-patches | 16 | 1575a6861936340a128b | 5c4b4e2f0a29fe778a31436395c46882315663a7e6bcea4eaeee3ae78f597e24 |
| history-patches | 18 | 5c545a5fee48afe48cd7 | 23d6cde04c628e5d22d9f857bebc6ea4e79a796b2955da98479e554b9079e238 |
| reachable-blobs | 12 | 9a36359ad07694aced7f | 7a94dde3e1f2c36117b8fa014ea5e0cccda0e8402940333012f57950b86a9558 |
| reachable-blobs | 15 | 35733d4dd80144c8fde2 | 8534d0a2452e844d7720ca33888fb3bd08e2c4c2a589df2ba284d87353a2a1de |
| reachable-blobs | 16 | 1efa75e855c14d1c5740 | 65a9e63639eacac49ec9cbb683680701848108b6197119ff41a1807a36d8b9cb |
| reachable-blobs | 18 | 6f87293ff14d9d31c231 | 429da3e1b22f532e1d2186b99d5bd4e3e1d2a1de5bdcbcf940f1c41cb58a2175 |
| selected-tree | 12 | 0acf7dfc9f99b2620a49 | 717b8898fb2e83b1fd0ac2831334eff54a48eb9bbe37ab802a43b8a12787d809 |
| selected-tree | 15 | ce499ba5e240c4f51222 | 4a6a1a805a01b5f1ba19d7bf0dbd4f063752c86b5026003b79f7c94e30d52de9 |
| selected-tree | 16 | 204f461401333824f2e1 | badc471bc4b1d78d14811e51d9a4456ed31fc42d43232e0c7141aaf6d2d90670 |
| selected-tree | 18 | 56241652d8b30307176c | 67bacb57e6ed794b451cb96364117b8eec82d541204ee23c07f3219e319476c8 |


## Final Draft PR Validation

- Latest scan: 47 findings and 165 coverage gaps.
- Legacy finding IDs: 41 unique IDs across 47 findings.
- New occurrence IDs: 47 unique IDs.
- Occurrence ID stability across two scans: PASS.
- Python syntax check: PASS.
- Git diff check: PASS.
- Synthetic credential detection: PASS.
- Scanner changes minimised to 13 added lines.
- Existing security enforcement retained.
- No active suppressions introduced.

The increase from 162 to 165 coverage gaps corresponds
to three additional research documents.

Dataset verification, credential owner review and
suppression approval remain outstanding.

This draft PR is not ready to merge.


## Approved Suppression Implementation

Date: 27 December 2026

Zhitian Jin authorised scoped suppression of confirmed
false positives via Microsoft Teams.

Implemented exact-record matching using
scripts/security/approved-dispositions.json.

### Results

- Original findings: 47
- Approved false-positive suppressions: 12
- Remaining unresolved findings: 35
- Reduction in blocking findings: 25.5%
- Coverage gaps: 167 (unchanged during suppression testing)
- Synthetic credential probe: PASS
- Finding preservation validation: PASS
- Suppression regression test: PASS
- Seven modified test records remained unresolved.

Suppressed records remain available in the audit report.
No detection rules or entire files have been excluded.

### Remaining Work

- Verify 24 suspected dataset false positives.
- Obtain owner review for 9 Google/Firebase findings.
- Obtain owner confirmation for 2 hCaptcha findings.
- Investigate 167 coverage gaps.
- Review the disposition implementation and validate hosted CI.

Security acceptance remains BLOCKED.
The regression test validates record matching, not complete
end-to-end security enforcement.
