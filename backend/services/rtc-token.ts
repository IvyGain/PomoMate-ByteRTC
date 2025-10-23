import crypto from 'crypto';

interface TokenConfig {
  appId: string;
  appKey: string;
  secretKey: string;
  roomId: string;
  userId: string;
  expireTime?: number; // seconds, default 3600 (1 hour)
}

export class BytePlusRTCTokenService {
  private static instance: BytePlusRTCTokenService;
  
  private constructor() {}
  
  public static getInstance(): BytePlusRTCTokenService {
    if (!BytePlusRTCTokenService.instance) {
      BytePlusRTCTokenService.instance = new BytePlusRTCTokenService();
    }
    return BytePlusRTCTokenService.instance;
  }
  
  /**
   * Generate BytePlus RTC Token
   * @param config Token configuration
   * @returns Generated token string
   */
  public generateToken(config: TokenConfig): string {
    const {
      appId,
      appKey,
      secretKey,
      roomId,
      userId,
      expireTime = 3600
    } = config;
    
    const currentTime = Math.floor(Date.now() / 1000);
    const expTime = currentTime + expireTime;
    
    // Create payload
    const payload = {
      app_id: appId,
      room_id: roomId,
      user_id: userId,
      exp: expTime,
      iat: currentTime
    };
    
    // Create signature
    const header = {
      alg: 'HS256',
      typ: 'JWT'
    };
    
    const encodedHeader = this.base64UrlEncode(JSON.stringify(header));
    const encodedPayload = this.base64UrlEncode(JSON.stringify(payload));
    
    const signature = crypto
      .createHmac('sha256', secretKey)
      .update(`${encodedHeader}.${encodedPayload}`)
      .digest('base64url');
    
    return `${encodedHeader}.${encodedPayload}.${signature}`;
  }
  
  /**
   * Validate token expiration
   * @param token JWT token
   * @returns boolean
   */
  public isTokenValid(token: string): boolean {
    try {
      const parts = token.split('.');
      if (parts.length !== 3) return false;
      
      const payload = JSON.parse(this.base64UrlDecode(parts[1]));
      const currentTime = Math.floor(Date.now() / 1000);
      
      return payload.exp > currentTime;
    } catch (error) {
      return false;
    }
  }
  
  private base64UrlEncode(str: string): string {
    return Buffer.from(str)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '');
  }
  
  private base64UrlDecode(str: string): string {
    str += '='.repeat((4 - str.length % 4) % 4);
    return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString();
  }
}

// Export singleton instance
export const rtcTokenService = BytePlusRTCTokenService.getInstance();