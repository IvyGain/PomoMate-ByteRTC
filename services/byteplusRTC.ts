/**
 * BytePlus RTC SDK Wrapper
 * This file provides a unified interface for BytePlus RTC functionality
 * Supports both actual SDK and mock implementation for development
 */

import { Platform } from 'react-native';

// Try to import actual BytePlus RTC SDK, fallback to mock if not available
let BytePlusRTC: any = null;
let isActualSDKAvailable = false;

// Only attempt to load the SDK on native platforms
if (Platform.OS !== 'web') {
  try {
    // Attempt to import the actual BytePlus RTC SDK
    BytePlusRTC = require('@byteplus/rtc-react-native');
    isActualSDKAvailable = true;
    console.log('[BytePlusRTC] Actual SDK loaded successfully');
  } catch (error) {
    console.log('[BytePlusRTC] Actual SDK not available, using mock implementation:', error);
    isActualSDKAvailable = false;
  }
} else {
  console.log('[BytePlusRTC] Web platform detected, using mock implementation');
  isActualSDKAvailable = false;
}

// BytePlus RTC SDK Types
export interface RTCEngineConfig {
  appId: string;
  logLevel?: 'verbose' | 'info' | 'warn' | 'error' | 'none';
  audioScenario?: 'communication' | 'media' | 'game_streaming';
  audioProfile?: 'standard' | 'high_quality' | 'high_quality_stereo';
}

export interface JoinRoomConfig {
  roomId: string;
  userId: string;
  token: string;
  userInfo?: {
    userName?: string;
    extraInfo?: string;
  };
}

export interface AudioProfile {
  quality: 'low' | 'medium' | 'high';
  noiseSuppress: boolean;
  echoCancellation: boolean;
  autoGainControl: boolean;
}

export interface RTCEngineEvents {
  onUserJoined: (userId: string, userInfo: any) => void;
  onUserLeft: (userId: string, reason: number) => void;
  onAudioVolumeIndication: (speakers: Array<{ userId: string; volume: number }>) => void;
  onConnectionStateChanged: (state: ConnectionState) => void;
  onNetworkQuality: (quality: NetworkQuality) => void;
  onError: (errorCode: number, errorMessage: string) => void;
  onWarning: (warningCode: number, warningMessage: string) => void;
  onRoomStateChanged: (roomId: string, state: RoomState) => void;
}

export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'failed';
export type NetworkQuality = 'excellent' | 'good' | 'poor' | 'bad' | 'very_bad' | 'down';
export type RoomState = 'idle' | 'joining' | 'joined' | 'leaving' | 'left';

export interface RTCEngine {
  // Core methods
  initialize(config: RTCEngineConfig): Promise<void>;
  destroy(): Promise<void>;
  
  // Room management
  joinRoom(config: JoinRoomConfig): Promise<void>;
  leaveRoom(): Promise<void>;
  
  // Audio control
  enableLocalAudio(enabled: boolean): Promise<void>;
  muteLocalAudio(muted: boolean): Promise<void>;
  setAudioProfile(profile: AudioProfile): Promise<void>;
  
  // Device management
  switchAudioDevice(device: 'speaker' | 'earpiece' | 'bluetooth'): Promise<void>;
  
  // Event handling
  on<K extends keyof RTCEngineEvents>(event: K, callback: RTCEngineEvents[K]): void;
  off<K extends keyof RTCEngineEvents>(event: K, callback: RTCEngineEvents[K]): void;
  
  // State queries
  getConnectionState(): ConnectionState;
  getRoomState(): RoomState;
  isLocalAudioEnabled(): boolean;
  isLocalAudioMuted(): boolean;
}

/**
 * Actual BytePlus RTC Engine implementation
 * Uses the real BytePlus RTC SDK when available
 */
class ActualRTCEngine implements RTCEngine {
  private rtcEngine: any = null;
  private config: RTCEngineConfig | null = null;
  private connectionState: ConnectionState = 'disconnected';
  private roomState: RoomState = 'idle';
  private localAudioEnabled = false;
  private localAudioMuted = false;
  private eventListeners: Map<string, Function[]> = new Map();
  private currentRoomId: string | null = null;
  private currentUserId: string | null = null;

  async initialize(config: RTCEngineConfig): Promise<void> {
    console.log('[ActualRTC] Initializing with config:', config);
    
    if (!BytePlusRTC) {
      throw new Error('BytePlus RTC SDK not available');
    }

    try {
      // Create RTC engine instance
      this.rtcEngine = await BytePlusRTC.createRTCVideo(config.appId);
      
      // Set up event listeners
      this.setupSDKEventListeners();
      
      // Configure audio settings
      await this.rtcEngine.setAudioScenario(this.mapAudioScenario(config.audioScenario || 'communication'));
      await this.rtcEngine.setAudioProfile(this.mapAudioProfile(config.audioProfile || 'standard'));
      
      this.config = config;
      this.connectionState = 'disconnected';
      
      console.log('[ActualRTC] Initialized successfully');
    } catch (error) {
      console.error('[ActualRTC] Initialization failed:', error);
      throw error;
    }
  }

  async destroy(): Promise<void> {
    console.log('[ActualRTC] Destroying engine');
    
    if (this.roomState === 'joined') {
      await this.leaveRoom();
    }
    
    if (this.rtcEngine) {
      await this.rtcEngine.destroy();
      this.rtcEngine = null;
    }
    
    this.config = null;
    this.connectionState = 'disconnected';
    this.roomState = 'idle';
    this.eventListeners.clear();
    
    console.log('[ActualRTC] Destroyed successfully');
  }

  async joinRoom(config: JoinRoomConfig): Promise<void> {
    console.log('[ActualRTC] Joining room:', config);
    
    if (!this.rtcEngine) {
      throw new Error('RTC Engine not initialized');
    }
    
    this.roomState = 'joining';
    this.connectionState = 'connecting';
    this.emit('onRoomStateChanged', config.roomId, 'joining');
    this.emit('onConnectionStateChanged', 'connecting');
    
    try {
      // Join room with BytePlus RTC SDK
      await this.rtcEngine.joinRoom(
        config.token,
        config.roomId,
        {
          userId: config.userId,
          ...config.userInfo
        }
      );
      
      this.currentRoomId = config.roomId;
      this.currentUserId = config.userId;
      this.roomState = 'joined';
      this.connectionState = 'connected';
      
      this.emit('onRoomStateChanged', config.roomId, 'joined');
      this.emit('onConnectionStateChanged', 'connected');
      
      console.log('[ActualRTC] Joined room successfully');
    } catch (error) {
      this.roomState = 'idle';
      this.connectionState = 'failed';
      this.emit('onRoomStateChanged', config.roomId, 'left');
      this.emit('onConnectionStateChanged', 'failed');
      console.error('[ActualRTC] Failed to join room:', error);
      throw error;
    }
  }

  async leaveRoom(): Promise<void> {
    console.log('[ActualRTC] Leaving room');
    
    if (this.roomState !== 'joined' || !this.rtcEngine) {
      return;
    }
    
    this.roomState = 'leaving';
    this.emit('onRoomStateChanged', this.currentRoomId!, 'leaving');
    
    try {
      await this.rtcEngine.leaveRoom();
      
      this.roomState = 'left';
      this.connectionState = 'disconnected';
      this.currentRoomId = null;
      this.currentUserId = null;
      
      this.emit('onRoomStateChanged', '', 'left');
      this.emit('onConnectionStateChanged', 'disconnected');
      
      console.log('[ActualRTC] Left room successfully');
    } catch (error) {
      console.error('[ActualRTC] Failed to leave room:', error);
      throw error;
    }
  }

  async enableLocalAudio(enabled: boolean): Promise<void> {
    console.log('[ActualRTC] Enable local audio:', enabled);
    
    if (!this.rtcEngine) {
      throw new Error('RTC Engine not initialized');
    }
    
    try {
      if (enabled) {
        await this.rtcEngine.startAudioCapture();
      } else {
        await this.rtcEngine.stopAudioCapture();
      }
      
      this.localAudioEnabled = enabled;
    } catch (error) {
      console.error('[ActualRTC] Failed to enable/disable local audio:', error);
      throw error;
    }
  }

  async muteLocalAudio(muted: boolean): Promise<void> {
    console.log('[ActualRTC] Mute local audio:', muted);
    
    if (!this.rtcEngine) {
      throw new Error('RTC Engine not initialized');
    }
    
    try {
      await this.rtcEngine.muteLocalAudio(muted);
      this.localAudioMuted = muted;
    } catch (error) {
      console.error('[ActualRTC] Failed to mute/unmute local audio:', error);
      throw error;
    }
  }

  async setAudioProfile(profile: AudioProfile): Promise<void> {
    console.log('[ActualRTC] Set audio profile:', profile);
    
    if (!this.rtcEngine) {
      throw new Error('RTC Engine not initialized');
    }
    
    try {
      // Set audio profile
      await this.rtcEngine.setAudioProfile(this.mapAudioProfile(profile.quality));
      
      // Enable/disable audio processing features
      if (profile.noiseSuppress) {
        await this.rtcEngine.enableAudioProcessor(BytePlusRTC.AudioProcessorType.NS, true);
      }
      
      if (profile.echoCancellation) {
        await this.rtcEngine.enableAudioProcessor(BytePlusRTC.AudioProcessorType.AEC, true);
      }
      
      if (profile.autoGainControl) {
        await this.rtcEngine.enableAudioProcessor(BytePlusRTC.AudioProcessorType.AGC, true);
      }
    } catch (error) {
      console.error('[ActualRTC] Failed to set audio profile:', error);
      throw error;
    }
  }

  async switchAudioDevice(device: 'speaker' | 'earpiece' | 'bluetooth'): Promise<void> {
    console.log('[ActualRTC] Switch audio device:', device);
    
    if (!this.rtcEngine) {
      throw new Error('RTC Engine not initialized');
    }
    
    try {
      const deviceType = this.mapAudioDevice(device);
      await this.rtcEngine.setAudioRoute(deviceType);
    } catch (error) {
      console.error('[ActualRTC] Failed to switch audio device:', error);
      throw error;
    }
  }

  on<K extends keyof RTCEngineEvents>(event: K, callback: RTCEngineEvents[K]): void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, []);
    }
    this.eventListeners.get(event)!.push(callback as Function);
  }

  off<K extends keyof RTCEngineEvents>(event: K, callback: RTCEngineEvents[K]): void {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      const index = listeners.indexOf(callback as Function);
      if (index > -1) {
        listeners.splice(index, 1);
      }
    }
  }

  getConnectionState(): ConnectionState {
    return this.connectionState;
  }

  getRoomState(): RoomState {
    return this.roomState;
  }

  isLocalAudioEnabled(): boolean {
    return this.localAudioEnabled;
  }

  isLocalAudioMuted(): boolean {
    return this.localAudioMuted;
  }

  private emit(event: string, ...args: any[]): void {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      listeners.forEach(listener => {
        try {
          listener(...args);
        } catch (error) {
          console.error(`[ActualRTC] Error in event listener for ${event}:`, error);
        }
      });
    }
  }

  private setupSDKEventListeners(): void {
    if (!this.rtcEngine) return;

    // User joined
    this.rtcEngine.on('onUserJoined', (data: any) => {
      console.log('[ActualRTC] User joined:', data);
      this.emit('onUserJoined', data.userId, data.userInfo);
    });

    // User left
    this.rtcEngine.on('onUserLeave', (data: any) => {
      console.log('[ActualRTC] User left:', data);
      this.emit('onUserLeft', data.userId, data.reason);
    });

    // Audio volume indication
    this.rtcEngine.on('onAudioVolumeIndication', (data: any) => {
      const speakers = data.speakers || [];
      this.emit('onAudioVolumeIndication', speakers);
    });

    // Connection state changed
    this.rtcEngine.on('onConnectionStateChanged', (data: any) => {
      console.log('[ActualRTC] Connection state changed:', data);
      this.connectionState = this.mapConnectionState(data.state);
      this.emit('onConnectionStateChanged', this.connectionState);
    });

    // Network quality
    this.rtcEngine.on('onNetworkQuality', (data: any) => {
      const quality = this.mapNetworkQuality(data.quality);
      this.emit('onNetworkQuality', quality);
    });

    // Error events
    this.rtcEngine.on('onError', (data: any) => {
      console.error('[ActualRTC] Error:', data);
      this.emit('onError', data.errorCode, data.errorMessage);
    });

    // Warning events
    this.rtcEngine.on('onWarning', (data: any) => {
      console.warn('[ActualRTC] Warning:', data);
      this.emit('onWarning', data.warningCode, data.warningMessage);
    });
  }

  private mapAudioScenario(scenario: string): any {
    if (!BytePlusRTC) return 0;
    
    switch (scenario) {
      case 'communication': return BytePlusRTC.AudioScenarioType.COMMUNICATION;
      case 'media': return BytePlusRTC.AudioScenarioType.MEDIA;
      case 'game_streaming': return BytePlusRTC.AudioScenarioType.GAME_STREAMING;
      default: return BytePlusRTC.AudioScenarioType.COMMUNICATION;
    }
  }

  private mapAudioProfile(profile: string): any {
    if (!BytePlusRTC) return 0;
    
    switch (profile) {
      case 'standard': return BytePlusRTC.AudioProfileType.STANDARD;
      case 'high_quality': return BytePlusRTC.AudioProfileType.HIGH_QUALITY;
      case 'high_quality_stereo': return BytePlusRTC.AudioProfileType.HIGH_QUALITY_STEREO;
      default: return BytePlusRTC.AudioProfileType.STANDARD;
    }
  }

  private mapAudioDevice(device: string): any {
    if (!BytePlusRTC) return 0;
    
    switch (device) {
      case 'speaker': return BytePlusRTC.AudioRoute.SPEAKERPHONE;
      case 'earpiece': return BytePlusRTC.AudioRoute.EARPIECE;
      case 'bluetooth': return BytePlusRTC.AudioRoute.BLUETOOTH;
      default: return BytePlusRTC.AudioRoute.SPEAKERPHONE;
    }
  }

  private mapConnectionState(state: any): ConnectionState {
    if (!BytePlusRTC) return 'disconnected';
    
    switch (state) {
      case BytePlusRTC.ConnectionState.DISCONNECTED: return 'disconnected';
      case BytePlusRTC.ConnectionState.CONNECTING: return 'connecting';
      case BytePlusRTC.ConnectionState.CONNECTED: return 'connected';
      case BytePlusRTC.ConnectionState.RECONNECTING: return 'reconnecting';
      case BytePlusRTC.ConnectionState.FAILED: return 'failed';
      default: return 'disconnected';
    }
  }

  private mapNetworkQuality(quality: any): NetworkQuality {
    if (!BytePlusRTC) return 'excellent';
    
    switch (quality) {
      case BytePlusRTC.NetworkQuality.EXCELLENT: return 'excellent';
      case BytePlusRTC.NetworkQuality.GOOD: return 'good';
      case BytePlusRTC.NetworkQuality.POOR: return 'poor';
      case BytePlusRTC.NetworkQuality.BAD: return 'bad';
      case BytePlusRTC.NetworkQuality.VERY_BAD: return 'very_bad';
      case BytePlusRTC.NetworkQuality.DOWN: return 'down';
      default: return 'excellent';
    }
  }
}

/**
 * Mock implementation of BytePlus RTC Engine
 * Used as fallback when actual SDK is not available
 */
class MockRTCEngine implements RTCEngine {
  private config: RTCEngineConfig | null = null;
  private connectionState: ConnectionState = 'disconnected';
  private roomState: RoomState = 'idle';
  private localAudioEnabled = false;
  private localAudioMuted = false;
  private eventListeners: Map<string, Function[]> = new Map();
  private currentRoomId: string | null = null;
  private currentUserId: string | null = null;

  async initialize(config: RTCEngineConfig): Promise<void> {
    console.log('[MockRTC] Initializing with config:', config);
    
    // Simulate initialization delay
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    this.config = config;
    this.connectionState = 'disconnected';
    
    console.log('[MockRTC] Initialized successfully');
  }

  async destroy(): Promise<void> {
    console.log('[MockRTC] Destroying engine');
    
    if (this.roomState === 'joined') {
      await this.leaveRoom();
    }
    
    this.config = null;
    this.connectionState = 'disconnected';
    this.roomState = 'idle';
    this.eventListeners.clear();
    
    console.log('[MockRTC] Destroyed successfully');
  }

  async joinRoom(config: JoinRoomConfig): Promise<void> {
    console.log('[MockRTC] Joining room:', config);
    
    if (!this.config) {
      throw new Error('RTC Engine not initialized');
    }
    
    this.roomState = 'joining';
    this.connectionState = 'connecting';
    this.emit('onRoomStateChanged', config.roomId, 'joining');
    this.emit('onConnectionStateChanged', 'connecting');
    
    // Simulate network delay
    await new Promise(resolve => setTimeout(resolve, 1500));
    
    this.currentRoomId = config.roomId;
    this.currentUserId = config.userId;
    this.roomState = 'joined';
    this.connectionState = 'connected';
    
    this.emit('onRoomStateChanged', config.roomId, 'joined');
    this.emit('onConnectionStateChanged', 'connected');
    
    // Simulate other users in the room
    setTimeout(() => {
      this.emit('onUserJoined', 'mock-user-1', { userName: 'Mock User 1' });
    }, 2000);
    
    console.log('[MockRTC] Joined room successfully');
  }

  async leaveRoom(): Promise<void> {
    console.log('[MockRTC] Leaving room');
    
    if (this.roomState !== 'joined') {
      return;
    }
    
    this.roomState = 'leaving';
    this.emit('onRoomStateChanged', this.currentRoomId!, 'leaving');
    
    // Simulate network delay
    await new Promise(resolve => setTimeout(resolve, 500));
    
    this.roomState = 'left';
    this.connectionState = 'disconnected';
    this.currentRoomId = null;
    this.currentUserId = null;
    
    this.emit('onRoomStateChanged', '', 'left');
    this.emit('onConnectionStateChanged', 'disconnected');
    
    console.log('[MockRTC] Left room successfully');
  }

  async enableLocalAudio(enabled: boolean): Promise<void> {
    console.log('[MockRTC] Enable local audio:', enabled);
    this.localAudioEnabled = enabled;
    
    if (enabled) {
      // Simulate audio volume indication
      this.startAudioVolumeSimulation();
    }
  }

  async muteLocalAudio(muted: boolean): Promise<void> {
    console.log('[MockRTC] Mute local audio:', muted);
    this.localAudioMuted = muted;
  }

  async setAudioProfile(profile: AudioProfile): Promise<void> {
    console.log('[MockRTC] Set audio profile:', profile);
    // Mock implementation - just log the profile
  }

  async switchAudioDevice(device: 'speaker' | 'earpiece' | 'bluetooth'): Promise<void> {
    console.log('[MockRTC] Switch audio device:', device);
    // Mock implementation - just log the device switch
  }

  on<K extends keyof RTCEngineEvents>(event: K, callback: RTCEngineEvents[K]): void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, []);
    }
    this.eventListeners.get(event)!.push(callback as Function);
  }

  off<K extends keyof RTCEngineEvents>(event: K, callback: RTCEngineEvents[K]): void {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      const index = listeners.indexOf(callback as Function);
      if (index > -1) {
        listeners.splice(index, 1);
      }
    }
  }

  getConnectionState(): ConnectionState {
    return this.connectionState;
  }

  getRoomState(): RoomState {
    return this.roomState;
  }

  isLocalAudioEnabled(): boolean {
    return this.localAudioEnabled;
  }

  isLocalAudioMuted(): boolean {
    return this.localAudioMuted;
  }

  private emit(event: string, ...args: any[]): void {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      listeners.forEach(listener => {
        try {
          listener(...args);
        } catch (error) {
          console.error(`[MockRTC] Error in event listener for ${event}:`, error);
        }
      });
    }
  }

  private startAudioVolumeSimulation(): void {
    if (!this.localAudioEnabled || this.localAudioMuted) {
      return;
    }

    // Simulate audio volume indication every 100ms
    const interval = setInterval(() => {
      if (!this.localAudioEnabled || this.roomState !== 'joined') {
        clearInterval(interval);
        return;
      }

      // Generate random volume levels
      const volume = this.localAudioMuted ? 0 : Math.random() * 100;
      
      this.emit('onAudioVolumeIndication', [
        { userId: this.currentUserId!, volume },
        { userId: 'mock-user-1', volume: Math.random() * 50 }
      ]);
    }, 100);
  }
}

/**
 * Create RTC Engine instance
 * Uses actual BytePlus RTC SDK when available, falls back to mock implementation
 */
export function createRTCEngine(): RTCEngine {
  // Check if BytePlus RTC SDK is available
  if (BytePlusRTC && typeof BytePlusRTC.createRTCVideo === 'function') {
    console.log('[RTC] Creating RTC Engine (Actual SDK)');
    return new ActualRTCEngine();
  } else {
    console.log('[RTC] Creating RTC Engine (Mock - SDK not available)');
    return new MockRTCEngine();
  }
}

/**
 * RTC Engine singleton for global access
 */
let rtcEngineInstance: RTCEngine | null = null;

export function getRTCEngine(): RTCEngine | null {
  return rtcEngineInstance;
}

export function setRTCEngine(engine: RTCEngine): void {
  rtcEngineInstance = engine;
}

export function destroyRTCEngine(): void {
  if (rtcEngineInstance) {
    rtcEngineInstance.destroy();
    rtcEngineInstance = null;
  }
}