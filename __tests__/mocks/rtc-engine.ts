// Mock for BytePlus RTC Engine
export const mockRTCEngine = {
  createEngine: jest.fn(() => Promise.resolve({
    joinRoom: jest.fn(() => Promise.resolve()),
    leaveRoom: jest.fn(() => Promise.resolve()),
    enableLocalAudio: jest.fn(() => Promise.resolve()),
    disableLocalAudio: jest.fn(() => Promise.resolve()),
    enableLocalVideo: jest.fn(() => Promise.resolve()),
    disableLocalVideo: jest.fn(() => Promise.resolve()),
    setAudioProfile: jest.fn(() => Promise.resolve()),
    setVideoProfile: jest.fn(() => Promise.resolve()),
    destroy: jest.fn(() => Promise.resolve()),
    on: jest.fn(),
    off: jest.fn(),
  })),
  destroyEngine: jest.fn(() => Promise.resolve()),
};

export const mockRTCEvents = {
  onJoinRoomResult: jest.fn(),
  onLeaveRoom: jest.fn(),
  onUserJoined: jest.fn(),
  onUserLeft: jest.fn(),
  onUserPublishStream: jest.fn(),
  onUserUnpublishStream: jest.fn(),
  onAudioVolumeIndication: jest.fn(),
  onNetworkQuality: jest.fn(),
  onConnectionStateChanged: jest.fn(),
};

// Note: This module is not currently used in the codebase
// The useVoiceRoom hook uses a mock RTC engine instead

// Basic test to satisfy Jest requirement
describe('RTC Engine Mock', () => {
  it('should create mock RTC engine', () => {
    expect(mockRTCEngine).toBeDefined();
    expect(mockRTCEngine.createEngine).toBeDefined();
    expect(typeof mockRTCEngine.createEngine).toBe('function');
  });

  it('should create mock RTC events', () => {
    expect(mockRTCEvents).toBeDefined();
    expect(mockRTCEvents.onJoinRoomResult).toBeDefined();
    expect(typeof mockRTCEvents.onJoinRoomResult).toBe('function');
  });
});