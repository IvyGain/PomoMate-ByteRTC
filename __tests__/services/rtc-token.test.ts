import { BytePlusRTCTokenService, rtcTokenService } from '../../backend/services/rtc-token';

describe('BytePlusRTCTokenService', () => {
  let tokenService: BytePlusRTCTokenService;

  beforeEach(() => {
    tokenService = BytePlusRTCTokenService.getInstance();
  });

  describe('getInstance', () => {
    it('should return singleton instance', () => {
      const instance1 = BytePlusRTCTokenService.getInstance();
      const instance2 = BytePlusRTCTokenService.getInstance();
      expect(instance1).toBe(instance2);
    });

    it('should return the same instance as exported rtcTokenService', () => {
      const instance = BytePlusRTCTokenService.getInstance();
      expect(instance).toBe(rtcTokenService);
    });
  });

  describe('generateToken', () => {
    const mockConfig = {
      appId: 'test-app-id',
      appKey: 'test-app-key',
      secretKey: 'test-secret-key',
      roomId: 'test-room-123',
      userId: 'user-456',
      expireTime: 3600,
    };

    it('should generate a valid JWT token', () => {
      const token = tokenService.generateToken(mockConfig);
      
      expect(token).toBeDefined();
      expect(typeof token).toBe('string');
      expect(token.split('.')).toHaveLength(3); // JWT format: header.payload.signature
    });

    it('should generate different tokens for different users', () => {
      const token1 = tokenService.generateToken(mockConfig);
      const token2 = tokenService.generateToken({
        ...mockConfig,
        userId: 'user-789',
      });
      
      expect(token1).not.toBe(token2);
    });

    it('should generate different tokens for different rooms', () => {
      const token1 = tokenService.generateToken(mockConfig);
      const token2 = tokenService.generateToken({
        ...mockConfig,
        roomId: 'test-room-456',
      });
      
      expect(token1).not.toBe(token2);
    });

    it('should include correct payload data', () => {
      const token = tokenService.generateToken(mockConfig);
      const parts = token.split('.');
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
      
      expect(payload.app_id).toBe(mockConfig.appId);
      expect(payload.room_id).toBe(mockConfig.roomId);
      expect(payload.user_id).toBe(mockConfig.userId);
      expect(payload.exp).toBeGreaterThan(Math.floor(Date.now() / 1000));
      expect(payload.iat).toBeLessThanOrEqual(Math.floor(Date.now() / 1000));
    });

    it('should use default expireTime when not provided', () => {
      const configWithoutExpire = {
        appId: 'test-app-id',
        appKey: 'test-app-key',
        secretKey: 'test-secret-key',
        roomId: 'test-room-123',
        userId: 'user-456',
      };
      
      const token = tokenService.generateToken(configWithoutExpire);
      const parts = token.split('.');
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
      
      const expectedExpTime = payload.iat + 3600; // Default 1 hour
      expect(payload.exp).toBe(expectedExpTime);
    });

    it('should handle custom expireTime', () => {
      const customExpireTime = 7200; // 2 hours
      const token = tokenService.generateToken({
        ...mockConfig,
        expireTime: customExpireTime,
      });
      
      const parts = token.split('.');
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
      
      const expectedExpTime = payload.iat + customExpireTime;
      expect(payload.exp).toBe(expectedExpTime);
    });
  });

  describe('isTokenValid', () => {
    const mockConfig = {
      appId: 'test-app-id',
      appKey: 'test-app-key',
      secretKey: 'test-secret-key',
      roomId: 'test-room-123',
      userId: 'user-456',
      expireTime: 3600,
    };

    it('should return true for valid token', () => {
      const token = tokenService.generateToken(mockConfig);
      expect(tokenService.isTokenValid(token)).toBe(true);
    });

    it('should return false for expired token', () => {
      const expiredConfig = {
        ...mockConfig,
        expireTime: -1, // Already expired
      };
      const token = tokenService.generateToken(expiredConfig);
      expect(tokenService.isTokenValid(token)).toBe(false);
    });

    it('should return false for malformed token', () => {
      expect(tokenService.isTokenValid('invalid-token')).toBe(false);
      expect(tokenService.isTokenValid('invalid.token')).toBe(false);
      expect(tokenService.isTokenValid('invalid.token.format.extra')).toBe(false);
    });

    it('should return false for token with invalid payload', () => {
      const invalidToken = 'header.invalid-payload.signature';
      expect(tokenService.isTokenValid(invalidToken)).toBe(false);
    });

    it('should return false for empty or null token', () => {
      expect(tokenService.isTokenValid('')).toBe(false);
      expect(tokenService.isTokenValid(null as any)).toBe(false);
      expect(tokenService.isTokenValid(undefined as any)).toBe(false);
    });
  });

  describe('base64UrlEncode/Decode', () => {
    it('should correctly encode and decode strings', () => {
      const testString = 'Hello, World! 123 @#$%';
      const token = tokenService.generateToken({
        appId: 'test',
        appKey: 'test',
        secretKey: 'test',
        roomId: 'test',
        userId: 'test',
      });
      
      // Test that the token can be parsed (implicitly tests encode/decode)
      expect(() => {
        const parts = token.split('.');
        JSON.parse(Buffer.from(parts[1], 'base64url').toString());
      }).not.toThrow();
    });
  });

  describe('error handling', () => {
    it('should handle missing required config fields', () => {
      expect(() => {
        tokenService.generateToken({} as any);
      }).toThrow();
    });

    it('should handle invalid secret key', () => {
      const invalidConfig = {
        appId: 'test-app-id',
        appKey: 'test-app-key',
        secretKey: '', // Empty secret key
        roomId: 'test-room-123',
        userId: 'user-456',
      };
      
      // Should not throw, but generate a token with empty signature
      expect(() => {
        tokenService.generateToken(invalidConfig);
      }).not.toThrow();
    });
  });

  describe('token security', () => {
    const mockConfig = {
      appId: 'test-app-id',
      appKey: 'test-app-key',
      secretKey: 'test-secret-key',
      roomId: 'test-room-123',
      userId: 'user-456',
    };

    it('should generate tokens with different signatures for different secret keys', () => {
      const token1 = tokenService.generateToken(mockConfig);
      const token2 = tokenService.generateToken({
        ...mockConfig,
        secretKey: 'different-secret-key',
      });
      
      const signature1 = token1.split('.')[2];
      const signature2 = token2.split('.')[2];
      
      expect(signature1).not.toBe(signature2);
    });

    it('should include proper JWT header', () => {
      const token = tokenService.generateToken(mockConfig);
      const parts = token.split('.');
      const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
      
      expect(header.alg).toBe('HS256');
      expect(header.typ).toBe('JWT');
    });
  });
})