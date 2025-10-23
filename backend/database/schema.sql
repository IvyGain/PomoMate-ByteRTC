-- PomoMate BytePlus RTC Database Schema
-- Voice communication tables for break sessions

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Users table (if not exists from auth system)
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    name VARCHAR(100) NOT NULL,
    voice_settings JSONB DEFAULT '{"autoJoin": true, "noiseSuppress": true, "defaultMuted": false}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Teams table
CREATE TABLE IF NOT EXISTS teams (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL,
    team_settings JSONB DEFAULT '{"maxParticipants": 8, "breakDuration": 300, "autoVoice": true}'::jsonb,
    owner_id UUID REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Team members table
CREATE TABLE IF NOT EXISTS team_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    team_id UUID REFERENCES teams(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(20) DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
    joined_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(team_id, user_id)
);

-- Break sessions table
CREATE TABLE IF NOT EXISTS break_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    team_id UUID REFERENCES teams(id) ON DELETE CASCADE,
    created_by UUID REFERENCES users(id) ON DELETE CASCADE,
    duration_seconds INTEGER NOT NULL DEFAULT 300,
    started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    ended_at TIMESTAMP WITH TIME ZONE,
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'ended', 'cancelled'))
);

-- Voice rooms table
CREATE TABLE IF NOT EXISTS voice_rooms (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    room_id VARCHAR(100) UNIQUE NOT NULL, -- BytePlus RTC room ID
    session_id UUID REFERENCES break_sessions(id) ON DELETE CASCADE,
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'ended', 'cancelled')),
    participants TEXT[] DEFAULT '{}', -- Array of user IDs
    max_participants INTEGER DEFAULT 8,
    room_config JSONB DEFAULT '{"audioOnly": true, "maxParticipants": 8}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Voice participants table
CREATE TABLE IF NOT EXISTS voice_participants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    room_id VARCHAR(100) REFERENCES voice_rooms(room_id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(20) DEFAULT 'joined' CHECK (status IN ('joined', 'left', 'muted', 'speaking')),
    joined_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    left_at TIMESTAMP WITH TIME ZONE,
    is_muted BOOLEAN DEFAULT false,
    audio_stats JSONB DEFAULT '{}'::jsonb,
    UNIQUE(room_id, user_id, joined_at) -- Allow same user to rejoin
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_teams_owner_id ON teams(owner_id);
CREATE INDEX IF NOT EXISTS idx_team_members_team_id ON team_members(team_id);
CREATE INDEX IF NOT EXISTS idx_team_members_user_id ON team_members(user_id);
CREATE INDEX IF NOT EXISTS idx_break_sessions_team_id ON break_sessions(team_id);
CREATE INDEX IF NOT EXISTS idx_break_sessions_started_at ON break_sessions(started_at DESC);
CREATE INDEX IF NOT EXISTS idx_voice_rooms_session_id ON voice_rooms(session_id);
CREATE INDEX IF NOT EXISTS idx_voice_rooms_room_id ON voice_rooms(room_id);
CREATE INDEX IF NOT EXISTS idx_voice_participants_room_id ON voice_participants(room_id);
CREATE INDEX IF NOT EXISTS idx_voice_participants_user_id ON voice_participants(user_id);
CREATE INDEX IF NOT EXISTS idx_voice_participants_status ON voice_participants(status);

-- Row Level Security (RLS) policies
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE break_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE voice_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE voice_participants ENABLE ROW LEVEL SECURITY;

-- Users policies
CREATE POLICY "Users can view own data" ON users FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can update own data" ON users FOR UPDATE USING (auth.uid() = id);

-- Teams policies
CREATE POLICY "Team members can view team" ON teams FOR SELECT USING (
    id IN (SELECT team_id FROM team_members WHERE user_id = auth.uid())
);
CREATE POLICY "Team owners can update team" ON teams FOR UPDATE USING (owner_id = auth.uid());
CREATE POLICY "Users can create teams" ON teams FOR INSERT WITH CHECK (owner_id = auth.uid());

-- Team members policies
CREATE POLICY "Team members can view team members" ON team_members FOR SELECT USING (
    team_id IN (SELECT team_id FROM team_members WHERE user_id = auth.uid())
);
CREATE POLICY "Team owners can manage members" ON team_members FOR ALL USING (
    team_id IN (SELECT id FROM teams WHERE owner_id = auth.uid())
);
CREATE POLICY "Users can join teams" ON team_members FOR INSERT WITH CHECK (user_id = auth.uid());

-- Break sessions policies
CREATE POLICY "Team members can view sessions" ON break_sessions FOR SELECT USING (
    team_id IN (SELECT team_id FROM team_members WHERE user_id = auth.uid())
);
CREATE POLICY "Team members can create sessions" ON break_sessions FOR INSERT WITH CHECK (
    team_id IN (SELECT team_id FROM team_members WHERE user_id = auth.uid()) AND
    created_by = auth.uid()
);
CREATE POLICY "Session creators can update sessions" ON break_sessions FOR UPDATE USING (
    created_by = auth.uid()
);

-- Voice rooms policies
CREATE POLICY "Team members can view voice rooms" ON voice_rooms FOR SELECT USING (
    session_id IN (
        SELECT bs.id FROM break_sessions bs
        JOIN team_members tm ON bs.team_id = tm.team_id
        WHERE tm.user_id = auth.uid()
    )
);
CREATE POLICY "Team members can create voice rooms" ON voice_rooms FOR INSERT WITH CHECK (
    session_id IN (
        SELECT bs.id FROM break_sessions bs
        JOIN team_members tm ON bs.team_id = tm.team_id
        WHERE tm.user_id = auth.uid()
    )
);
CREATE POLICY "Team members can update voice rooms" ON voice_rooms FOR UPDATE USING (
    session_id IN (
        SELECT bs.id FROM break_sessions bs
        JOIN team_members tm ON bs.team_id = tm.team_id
        WHERE tm.user_id = auth.uid()
    )
);

-- Voice participants policies
CREATE POLICY "Participants can view room participants" ON voice_participants FOR SELECT USING (
    room_id IN (
        SELECT vr.room_id FROM voice_rooms vr
        JOIN break_sessions bs ON vr.session_id = bs.id
        JOIN team_members tm ON bs.team_id = tm.team_id
        WHERE tm.user_id = auth.uid()
    )
);
CREATE POLICY "Users can manage own participation" ON voice_participants FOR ALL USING (
    user_id = auth.uid()
);

-- Grant permissions
GRANT SELECT, UPDATE ON users TO authenticated;
GRANT SELECT ON users TO anon;
GRANT ALL PRIVILEGES ON teams TO authenticated;
GRANT SELECT ON teams TO anon;
GRANT ALL PRIVILEGES ON team_members TO authenticated;
GRANT SELECT ON team_members TO anon;
GRANT ALL PRIVILEGES ON break_sessions TO authenticated;
GRANT SELECT ON break_sessions TO anon;
GRANT ALL PRIVILEGES ON voice_rooms TO authenticated;
GRANT SELECT ON voice_rooms TO anon;
GRANT ALL PRIVILEGES ON voice_participants TO authenticated;
GRANT SELECT ON voice_participants TO anon;

-- Functions for automatic timestamp updates
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Triggers for automatic timestamp updates
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_teams_updated_at BEFORE UPDATE ON teams
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_voice_rooms_updated_at BEFORE UPDATE ON voice_rooms
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Sample data (optional)
-- Insert sample team settings
INSERT INTO teams (name, team_settings, owner_id) VALUES
('Development Team', '{"maxParticipants": 6, "breakDuration": 300, "autoVoice": true}', 
 (SELECT id FROM users LIMIT 1))
ON CONFLICT DO NOTHING;

-- Update default voice settings for existing users
UPDATE users SET voice_settings = '{"autoJoin": true, "noiseSuppress": true, "defaultMuted": false, "audioQuality": "standard"}'::jsonb 
WHERE voice_settings IS NULL;