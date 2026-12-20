import signInWithEmail from '@/services/authentication/signInWithEmail';
import registerWithEmail from '@/services/authentication/registerWithEmail';
import { forgotPasswordReducer, createInitialForgotPasswordState } from '@/app/forgotPasswordState';
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';

jest.mock('firebase/auth', () => ({
  signInWithEmailAndPassword: jest.fn(),
  createUserWithEmailAndPassword: jest.fn(),
  sendEmailVerification: jest.fn(),
}));

jest.mock('firebase/firestore', () => ({
  doc: jest.fn().mockReturnValue({}),
  getDoc: jest.fn(),
  setDoc: jest.fn(),
}));

jest.mock('@/config/firebaseConfig', () => ({
  auth: { currentUser: null },
  fdb: {},
}));

describe('Forgot password reducer lifecycle', () => {
  it('preserves email while transitioning through submit, success, and error states', () => {
    const initial = createInitialForgotPasswordState('test@example.com');

    const started = forgotPasswordReducer(initial, { type: 'SUBMIT_STARTED' });
    expect(started.email).toBe('test@example.com');
    expect(started.status).toBe('submitting');

    const success = forgotPasswordReducer(started, { type: 'SUBMIT_SUCCESS' });
    expect(success.status).toBe('success');
    expect(success.successMessage).toBe('Reset link sent. Check your inbox.');

    const failure = forgotPasswordReducer(success, {
      type: 'SUBMIT_FAILURE',
      message: 'That account could not be reached.',
    });
    expect(failure.status).toBe('error');
    expect(failure.email).toBe('test@example.com');
    expect(failure.errorMessage).toBe('That account could not be reached.');
  });
});

describe('Authentication Services Mappings', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('signInWithEmail', () => {
    it('rejects invalid email before calling Firebase', async () => {
      const result = await signInWithEmail('not-an-email', 'password123');

      expect(result).toEqual({
        success: false,
        message: 'Enter a valid email address.',
      });
      expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
    });

    it('requires a password before calling Firebase', async () => {
      const result = await signInWithEmail('test@example.com', '');

      expect(result).toEqual({
        success: false,
        message: 'Enter your password.',
      });
      expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
    });

    it('should return success: true on valid sign in', async () => {
      (signInWithEmailAndPassword as jest.Mock).mockResolvedValueOnce({
        user: { uid: 'test-user-id', email: 'test@example.com' },
      });

      const result = await signInWithEmail('test@example.com', 'password123');

      expect(signInWithEmailAndPassword).toHaveBeenCalledWith(expect.anything(), 'test@example.com', 'password123');
      expect(result).toEqual({ success: true });
    });

    it('normalizes email without trimming the password', async () => {
      (signInWithEmailAndPassword as jest.Mock).mockResolvedValueOnce({
        user: { uid: 'test-user-id', email: 'test@example.com' },
      });

      await signInWithEmail(' Test@Example.com ', ' password123 ');

      expect(signInWithEmailAndPassword).toHaveBeenCalledWith(
        expect.anything(),
        'test@example.com',
        ' password123 '
      );
    });

    it('should map auth/invalid-email error code', async () => {
      (signInWithEmailAndPassword as jest.Mock).mockRejectedValueOnce({
        code: 'auth/invalid-email',
      });

      const result = await signInWithEmail('test@example.com', 'password123');

      expect(result).toEqual({
        success: false,
        message: 'Enter a valid email address.',
      });
    });

    it('should map auth/wrong-password error code', async () => {
      (signInWithEmailAndPassword as jest.Mock).mockRejectedValueOnce({
        code: 'auth/wrong-password',
      });

      const result = await signInWithEmail('test@example.com', 'wrongpassword');

      expect(result).toEqual({ success: false, message: 'Incorrect Password' });
    });

    it('should map auth/user-not-found error code', async () => {
      (signInWithEmailAndPassword as jest.Mock).mockRejectedValueOnce({
        code: 'auth/user-not-found',
      });

      const result = await signInWithEmail('nonexistent@example.com', 'password123');

      expect(result).toEqual({ success: false, message: 'No account with that email was found' });
    });

    it('should map auth/invalid-credential error code', async () => {
      (signInWithEmailAndPassword as jest.Mock).mockRejectedValueOnce({
        code: 'auth/invalid-credential',
      });

      const result = await signInWithEmail('test@example.com', 'password123');

      expect(result).toEqual({
        success: false,
        message: 'Invalid credentials. Check your email or password.',
      });
    });

    it('should map unexpected errors to generic error message', async () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      (signInWithEmailAndPassword as jest.Mock).mockRejectedValueOnce({
        code: 'auth/internal-error',
        message: 'Internal server error',
      });

      const result = await signInWithEmail('test@example.com', 'password123');

      expect(result).toEqual({
        success: false,
        message: 'An unexpected error occurred. Please try again later.',
      });
      consoleSpy.mockRestore();
    });
  });

  describe('registerWithEmail', () => {
    it('should return success: true and create DB user when user does not exist', async () => {
      const mockUser = { uid: 'new-uid-123', email: 'newuser@example.com' };
      (createUserWithEmailAndPassword as jest.Mock).mockResolvedValueOnce({
        user: mockUser,
      });
      (getDoc as jest.Mock).mockResolvedValueOnce({
        exists: () => false,
      });
      (setDoc as jest.Mock).mockResolvedValueOnce(undefined);
      (sendEmailVerification as jest.Mock).mockResolvedValueOnce(undefined);

      const result = await registerWithEmail('John', 'Doe', 'newuser@example.com', 'securepass123');

      expect(createUserWithEmailAndPassword).toHaveBeenCalledWith(expect.anything(), 'newuser@example.com', 'securepass123');
      expect(getDoc).toHaveBeenCalled();
      expect(setDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          uid: 'new-uid-123',
          firstName: 'John',
          lastName: 'Doe',
          email: 'newuser@example.com',
          hasOnboarded: false,
        })
      );
      expect(sendEmailVerification).toHaveBeenCalledWith(mockUser);
      expect(result).toEqual({ success: true });
    });

    it('should return success: true without creating DB user if user already exists in database', async () => {
      const mockUser = {
      uid: 'existing-uid-456',
      email: 'existing@example.com',
      emailVerified: true,
      };
      (createUserWithEmailAndPassword as jest.Mock).mockResolvedValueOnce({
        user: mockUser,
      });
      (getDoc as jest.Mock).mockResolvedValueOnce({
        exists: () => true,
      });

      const result = await registerWithEmail('Jane', 'Doe', 'existing@example.com', 'securepass123');

      expect(setDoc).not.toHaveBeenCalled();
      expect(sendEmailVerification).not.toHaveBeenCalled();
      expect(result).toEqual({ success: true });
    });

    it('should map auth/weak-password error code', async () => {
      (createUserWithEmailAndPassword as jest.Mock).mockRejectedValueOnce({
        code: 'auth/weak-password',
      });

      const result = await registerWithEmail('John', 'Doe', 'test@example.com', '123');

      expect(result).toEqual({
        success: false,
        message: 'Weak Password. Should be at least 6 characters',
      });
    });

    it('should map auth/email-already-in-use error code', async () => {
      (createUserWithEmailAndPassword as jest.Mock).mockRejectedValueOnce({
        code: 'auth/email-already-in-use',
      });

      const result = await registerWithEmail('John', 'Doe', 'existing@example.com', 'securepass123');

      expect(result).toEqual({
        success: false,
        message: 'This email is already in use.',
      });
    });

    it('should map auth/invalid-email error code', async () => {
      (createUserWithEmailAndPassword as jest.Mock).mockRejectedValueOnce({
        code: 'auth/invalid-email',
      });

      const result = await registerWithEmail('John', 'Doe', 'invalidemail', 'securepass123');

      expect(result).toEqual({
        success: false,
        message: 'Invalid Email',
      });
    });

    it('should sanitize unexpected registration errors', async () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      const unexpectedError = {
        code: 'auth/network-request-failed',
        message: 'Sensitive Firebase provider error',
      };

      (createUserWithEmailAndPassword as jest.Mock).mockRejectedValueOnce(
        unexpectedError
      );

      const result = await registerWithEmail(
        'John',
        'Doe',
        'test@example.com',
        'securepass123'
      );

      expect(result).toEqual({
        success: false,
        message: 'Unable to complete registration. Please try again later.',
      });

      expect(result.message).not.toContain(
        'Sensitive Firebase provider error'
      );

      consoleSpy.mockRestore();
    });

    it('should return a safe recoverable error when Firestore provisioning fails', async () => {
      const mockUser = {
        uid: 'partial-user-123',
        email: 'partial@example.com',
        emailVerified: false,
      };

      (createUserWithEmailAndPassword as jest.Mock).mockResolvedValueOnce({
        user: mockUser,
      });

      (getDoc as jest.Mock).mockResolvedValueOnce({
        exists: () => false,
      });

      (setDoc as jest.Mock).mockRejectedValueOnce(
        new Error('Sensitive Firestore internal error')
      );

      const result = await registerWithEmail(
        'John',
        'Doe',
        'partial@example.com',
        'securepass123'
      );

      expect(result.success).toBe(false);
      expect(result.message).not.toContain('Sensitive Firestore internal error');
      expect(sendEmailVerification).not.toHaveBeenCalled();
    });

    it('should recover an existing Auth user when the Firestore user document is missing', async () => {
      const mockUser = {
        uid: 'recover-user-123',
        email: 'recover@example.com',
        emailVerified: false,
      };

      // Registration retry finds that Firebase Auth already contains the account.
      (createUserWithEmailAndPassword as jest.Mock).mockRejectedValueOnce({
        code: 'auth/email-already-in-use',
      });

      // Authenticate the existing account using the supplied credentials.
      (signInWithEmailAndPassword as jest.Mock).mockResolvedValueOnce({
        user: mockUser,
      });

      // The previous registration failed before Firestore provisioning.
      (getDoc as jest.Mock).mockResolvedValueOnce({
        exists: () => false,
      });

      (setDoc as jest.Mock).mockResolvedValueOnce(undefined);
      (sendEmailVerification as jest.Mock).mockResolvedValueOnce(undefined);

      const result = await registerWithEmail(
        'John',
        'Doe',
        'recover@example.com',
        'securepass123'
      );

      expect(signInWithEmailAndPassword).toHaveBeenCalledWith(
        expect.anything(),
        'recover@example.com',
        'securepass123'
      );

      expect(setDoc).toHaveBeenCalledTimes(1);

      expect(setDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          uid: 'recover-user-123',
          firstName: 'John',
          lastName: 'Doe',
          email: 'recover@example.com',
        })
      );

      expect(sendEmailVerification).toHaveBeenCalledWith(mockUser);
      expect(result).toEqual({ success: true });
    });

    it('should not create a duplicate Firestore document when recovering an already provisioned user', async () => {
      const mockUser = {
        uid: 'existing-user-123',
        email: 'existing@example.com',
        emailVerified: false,
      };

      (createUserWithEmailAndPassword as jest.Mock).mockRejectedValueOnce({
        code: 'auth/email-already-in-use',
      });

      (signInWithEmailAndPassword as jest.Mock).mockResolvedValueOnce({
        user: mockUser,
      });

      (getDoc as jest.Mock).mockResolvedValueOnce({
        exists: () => true,
      });

      const result = await registerWithEmail(
        'Jane',
        'Doe',
        'existing@example.com',
        'securepass123'
      );

      expect(setDoc).not.toHaveBeenCalled();
      expect(setDoc).not.toHaveBeenCalled();
      expect(result).toEqual({
        success: false,
        message: 'This email is already in use.',
      });
    });

    it('should return a safe recoverable error when verification email sending fails', async () => {
      const mockUser = {
        uid: 'verification-user-123',
        email: 'verify@example.com',
        emailVerified: false,
      };

      (createUserWithEmailAndPassword as jest.Mock).mockResolvedValueOnce({
        user: mockUser,
      });

      (getDoc as jest.Mock).mockResolvedValueOnce({
        exists: () => false,
      });

      (setDoc as jest.Mock).mockResolvedValueOnce(undefined);

      (sendEmailVerification as jest.Mock).mockRejectedValueOnce(
        new Error('Sensitive Firebase verification provider error')
      );

      const result = await registerWithEmail(
        'John',
        'Doe',
        'verify@example.com',
        'securepass123'
      );

      // Firestore provisioning completed before verification failed.
      expect(setDoc).toHaveBeenCalledTimes(1);

      expect(result.success).toBe(false);
      expect(result.message).not.toContain(
        'Sensitive Firebase verification provider error'
      );
    });
  });
});
