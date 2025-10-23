import { renderHook } from '@testing-library/react-native';
import { useVoiceRoom } from '../../hooks/useVoiceRoom';

// Mock the voice store
jest.mock('../../store/voiceStore', () => ({
  useVoiceStore: jest.fn(() => ({
    isInitialized: false,
    error: null,
    initializeRTC: jest.fn(),
    joinRoom: jest.fn(),
    leaveRoom: jest.fn(),
    toggleMute: jest.fn(),
  })),
}));

describe('useVoiceRoom', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should return voice room functionality', () => {
    const { result } = renderHook(() => useVoiceRoom());
    
    expect(result.current).toBeDefined();
    expect(typeof result.current.initializeRTC).toBe('function');
    expect(typeof result.current.joinRoom).toBe('function');
    expect(typeof result.current.leaveRoom).toBe('function');
    expect(typeof result.current.toggleMute).toBe('function');
  });

  it('should have initial state', () => {
    const { result } = renderHook(() => useVoiceRoom());
    
    expect(result.current.isInitialized).toBe(false);
    expect(result.current.error).toBe(null);
  });
});