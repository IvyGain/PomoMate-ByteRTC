import { RoomManager } from '../../backend/services/room-manager';

// Mock Supabase
jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      single: jest.fn(() => Promise.resolve({ data: null, error: null })),
    })),
  })),
}));

describe('RoomManager', () => {
  let roomManager: RoomManager;

  beforeEach(() => {
    roomManager = RoomManager.getInstance();
    jest.clearAllMocks();
  });

  describe('Singleton pattern', () => {
    it('should return the same instance', () => {
      const instance1 = RoomManager.getInstance();
      const instance2 = RoomManager.getInstance();
      expect(instance1).toBe(instance2);
    });

    it('should be defined', () => {
      expect(roomManager).toBeDefined();
      expect(roomManager).toBeInstanceOf(RoomManager);
    });
  });

  describe('Room management methods', () => {
    it('should have required methods', () => {
      expect(typeof roomManager.createRoom).toBe('function');
      expect(typeof roomManager.findRoomBySessionId).toBe('function');
      expect(typeof roomManager.addParticipant).toBe('function');
      expect(typeof roomManager.removeParticipant).toBe('function');
      expect(typeof roomManager.closeRoom).toBe('function');
      expect(typeof roomManager.getRoom).toBe('function');
      expect(typeof roomManager.getRoomParticipants).toBe('function');
    });
  });
});