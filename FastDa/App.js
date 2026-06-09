import { StatusBar } from 'expo-status-bar';
import { useState, useEffect, useRef } from 'react';
import {
  StyleSheet, Text, TextInput, TouchableOpacity,
  View, ActivityIndicator, ScrollView, KeyboardAvoidingView, Platform,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { supabase } from './lib/supabase/client';

export default function App() {
  const [session, setSession] = useState(null); // { deviceId, username }
  const [loading, setLoading] = useState(true);
  const [screen, setScreen] = useState('home'); // 'home' | 'createMeetup'

  useEffect(() => {
    (async () => {
      const deviceId = await SecureStore.getItemAsync('deviceId');
      const storedUsername = await SecureStore.getItemAsync('username');
      if (deviceId && storedUsername) setSession({ deviceId, username: storedUsername });
      setLoading(false);
    })();
  }, []);

  if (loading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator color="#111" />
        <StatusBar style="dark" />
      </View>
    );
  }

  if (!session) return <OnboardingScreen onSession={setSession} />;
  if (screen === 'createMeetup') return <CreateMeetupScreen session={session} onBack={() => setScreen('home')} />;

  return (
    <View style={styles.container}>
      <Text style={styles.welcome}>Hey, {session.username}</Text>
      <Text style={styles.sub}>Ready to call someone out?</Text>
      <TouchableOpacity style={styles.button} onPress={() => setScreen('createMeetup')}>
        <Text style={styles.buttonText}>+ New Meetup</Text>
      </TouchableOpacity>
      <StatusBar style="dark" />
    </View>
  );
}

function OnboardingScreen({ onSession }) {
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function createSession() {
    const trimmed = username.trim();
    if (!trimmed) return;
    setLoading(true);
    setError('');

    const deviceId = await Crypto.randomUUID();
    const { error: dbError } = await supabase.from('profiles').insert({ id: deviceId, username: trimmed });

    if (dbError) {
      setError(dbError.message);
      setLoading(false);
      return;
    }

    await SecureStore.setItemAsync('deviceId', deviceId);
    await SecureStore.setItemAsync('username', trimmed);
    onSession({ deviceId, username: trimmed });
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>LeRetard</Text>
      <Text style={styles.sub}>Pick a username to get started</Text>
      <TextInput
        style={styles.input}
        placeholder="username"
        placeholderTextColor="#bbb"
        value={username}
        onChangeText={setUsername}
        autoCapitalize="none"
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <TouchableOpacity style={styles.button} onPress={createSession} disabled={loading}>
        {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Let's go</Text>}
      </TouchableOpacity>
      <StatusBar style="dark" />
    </View>
  );
}

function LocationInput({ onSelect }) {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);
  const debounceRef = useRef(null);

  function handleChange(text) {
    setQuery(text);
    onSelect({ text, lat: null, lng: null });
    clearTimeout(debounceRef.current);
    if (text.length < 3) { setSuggestions([]); return; }
    debounceRef.current = setTimeout(() => search(text), 600);
  }

  async function search(q) {
    setSearching(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=5`,
        { headers: { 'User-Agent': 'LeRetard/1.0' } }
      );
      setSuggestions(await res.json());
    } catch {
      setSuggestions([]);
    }
    setSearching(false);
  }

  function pick(item) {
    setQuery(item.display_name);
    setSuggestions([]);
    onSelect({ text: item.display_name, lat: parseFloat(item.lat), lng: parseFloat(item.lon) });
  }

  return (
    <View style={{ marginBottom: 20 }}>
      <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', marginBottom: 0 }]}>
        <TextInput
          style={{ flex: 1, color: '#111', fontSize: 16 }}
          placeholder="Bar du Coin, Paris"
          placeholderTextColor="#bbb"
          value={query}
          onChangeText={handleChange}
        />
        {searching && <ActivityIndicator size="small" color="#aaa" />}
      </View>
      {suggestions.length > 0 && (
        <View style={styles.suggestions}>
          {suggestions.map((item, i) => (
            <TouchableOpacity
              key={item.place_id}
              style={[styles.suggestion, i < suggestions.length - 1 && styles.suggestionBorder]}
              onPress={() => pick(item)}
            >
              <Text style={styles.suggestionText} numberOfLines={2}>{item.display_name}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
}

function CreateMeetupScreen({ session, onBack }) {
  const [form, setForm] = useState({ title: '', scheduled_at: '', punishment: '' });
  const [location, setLocation] = useState({ text: '', lat: null, lng: null });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  function set(key, value) {
    setForm(prev => ({ ...prev, [key]: value }));
  }

  async function submit() {
    const { title, scheduled_at, punishment } = form;
    if (!title.trim() || !location.text.trim() || !scheduled_at.trim() || !punishment.trim()) {
      setError('All fields are required.');
      return;
    }

    const date = new Date(scheduled_at);
    if (isNaN(date.getTime())) {
      setError('Invalid date. Use format: YYYY-MM-DD HH:MM');
      return;
    }

    setLoading(true);
    setError('');

    const { error: dbError } = await supabase.from('meetups').insert({
      title: title.trim(),
      location: location.text,
      lat: location.lat,
      lng: location.lng,
      scheduled_at: date.toISOString(),
      punishment: punishment.trim(),
      created_by: session.deviceId,
    });

    if (dbError) {
      setError(dbError.message);
      setLoading(false);
      return;
    }

    setDone(true);
    setLoading(false);
  }

  if (done) {
    return (
      <View style={styles.container}>
        <Text style={styles.welcome}>Meetup created!</Text>
        <Text style={styles.sub}>Someone's going to be late.</Text>
        <TouchableOpacity style={styles.button} onPress={onBack}>
          <Text style={styles.buttonText}>Back</Text>
        </TouchableOpacity>
        <StatusBar style="dark" />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.scrollContainer}>
        <TouchableOpacity onPress={onBack}>
          <Text style={styles.back}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>New Meetup</Text>

        <Text style={styles.label}>Title</Text>
        <TextInput style={styles.input} placeholder="Friday night drinks" placeholderTextColor="#bbb"
          value={form.title} onChangeText={v => set('title', v)} />

        <Text style={styles.label}>Location</Text>
        <LocationInput onSelect={setLocation} />

        <Text style={styles.label}>When (YYYY-MM-DD HH:MM)</Text>
        <TextInput style={styles.input} placeholder="2025-12-31 20:00" placeholderTextColor="#bbb"
          value={form.scheduled_at} onChangeText={v => set('scheduled_at', v)} />

        <Text style={styles.label}>Punishment for latecomers</Text>
        <TextInput style={styles.input} placeholder="First round of drinks" placeholderTextColor="#bbb"
          value={form.punishment} onChangeText={v => set('punishment', v)} />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <TouchableOpacity style={styles.button} onPress={submit} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Create Meetup</Text>}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f7f7f5',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  scrollContainer: {
    backgroundColor: '#f7f7f5',
    padding: 24,
    paddingTop: 60,
    flexGrow: 1,
  },
  title: {
    color: '#111',
    fontSize: 32,
    fontWeight: '700',
    marginBottom: 8,
  },
  welcome: {
    color: '#111',
    fontSize: 24,
    fontWeight: '600',
  },
  sub: {
    color: '#aaa',
    fontSize: 14,
    marginBottom: 32,
  },
  label: {
    color: '#aaa',
    fontSize: 12,
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  input: {
    width: '100%',
    backgroundColor: '#fff',
    color: '#111',
    padding: 16,
    borderRadius: 10,
    fontSize: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#e8e8e6',
  },
  button: {
    width: '100%',
    backgroundColor: '#111',
    padding: 16,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 4,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  back: {
    color: '#aaa',
    fontSize: 15,
    marginBottom: 24,
  },
  error: {
    color: '#c0392b',
    marginBottom: 12,
    fontSize: 13,
  },
  suggestions: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderTopWidth: 0,
    borderColor: '#e8e8e6',
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
    overflow: 'hidden',
  },
  suggestion: {
    padding: 14,
  },
  suggestionBorder: {
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0ee',
  },
  suggestionText: {
    color: '#333',
    fontSize: 14,
  },
});
