import { StatusBar } from 'expo-status-bar';
import { useState, useEffect, useRef } from 'react';
import {
  StyleSheet, Text, TextInput, TouchableOpacity,
  View, ActivityIndicator, ScrollView, KeyboardAvoidingView,
  Platform, Modal, SafeAreaView, Dimensions,
} from 'react-native';

const { width: W, height: H } = Dimensions.get('window');
const BW = 390;
const BH = 844;
const s  = (n) => Math.round((W / BW) * n);
const vs = (n) => Math.round((H / BH) * n);
const ms = (n, f = 0.5) => Math.round(n + (s(n) - n) * f);

const C = {
  bg:       '#FFF2EA',   // light peach background
  surface:  '#FFFFFF',   // inputs, cards
  border:   '#F0D4BC',   // borders, dividers
  primary:  '#D45E28',   // avatar, buttons, FAB
  textMain: '#1C0800',   // headings and body
  textSub:  '#C4906A',   // secondary / labels
  textHint: '#D8AA88',   // placeholders / hints
  error:    '#C0392B',
};
import MapView, { Marker } from 'react-native-maps';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as Location from 'expo-location';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { supabase } from './lib/supabase/client';

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [screen, setScreen] = useState('home');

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
        <ActivityIndicator color={C.primary} />
        <StatusBar style="dark" />
      </View>
    );
  }

  if (!session) return <OnboardingScreen onSession={setSession} />;
  if (screen === 'createMeetup') return <CreateMeetupScreen session={session} onBack={() => setScreen('home')} />;

  return (
    <SafeAreaView style={homeStyles.screen}>
      <StatusBar style="dark" />

      <View style={homeStyles.header}>
        <View style={homeStyles.avatar}>
          <Text style={homeStyles.avatarLetter}>
            {session.username.charAt(0).toUpperCase()}
          </Text>
        </View>
        <Text style={homeStyles.username}>{session.username}</Text>
        <Text style={homeStyles.greeting}>Ready to call someone out?</Text>
      </View>

      <View style={homeStyles.divider} />

      <Text style={homeStyles.sectionTitle}>UPCOMING</Text>

      <View style={homeStyles.emptyState}>
        <Text style={homeStyles.emptyIcon}>🗓</Text>
        <Text style={homeStyles.emptyText}>No meetups scheduled</Text>
        <Text style={homeStyles.emptyHint}>Create one with the button below</Text>
      </View>

      <TouchableOpacity style={homeStyles.fab} onPress={() => setScreen('createMeetup')}>
        <Text style={homeStyles.fabIcon}>＋</Text>
      </TouchableOpacity>
    </SafeAreaView>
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
        placeholderTextColor={C.textHint}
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

const DEFAULT_REGION = { latitude: 48.8566, longitude: 2.3522, latitudeDelta: 0.1, longitudeDelta: 0.1 };

function LocationPickerModal({ visible, onConfirm, onClose }) {
  const mapRef = useRef(null);
  const debounceRef = useRef(null);
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [marker, setMarker] = useState(null);
  const [initialRegion, setInitialRegion] = useState(null);
  const [userCity, setUserCity] = useState(null);

  useEffect(() => {
    if (!visible) return;
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') { setInitialRegion(DEFAULT_REGION); return; }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude } = pos.coords;
      setInitialRegion({ latitude, longitude, latitudeDelta: 0.1, longitudeDelta: 0.1 });

      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json`,
          { headers: { 'User-Agent': 'LeRetard/1.0' } }
        );
        const data = await res.json();
        const city = data.address?.city || data.address?.town || data.address?.village;
        if (city) setUserCity(city);
      } catch {}
    })();
  }, [visible]);

  function handleChange(text) {
    setQuery(text);
    clearTimeout(debounceRef.current);
    if (text.length < 3) { setSuggestions([]); return; }
    debounceRef.current = setTimeout(() => search(text), 600);
  }

  async function search(q) {
    setSearching(true);
    try {
      const scopedQuery = userCity ? `${q}, ${userCity}` : q;
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(scopedQuery)}&format=json&limit=5`,
        { headers: { 'User-Agent': 'LeRetard/1.0' } }
      );
      setSuggestions(await res.json());
    } catch {
      setSuggestions([]);
    }
    setSearching(false);
  }

  function pick(item) {
    const lat = parseFloat(item.lat);
    const lng = parseFloat(item.lon);
    setQuery(item.display_name);
    setSuggestions([]);
    setMarker({ lat, lng, text: item.display_name });
    mapRef.current?.animateToRegion(
      { latitude: lat, longitude: lng, latitudeDelta: 0.05, longitudeDelta: 0.05 },
      600
    );
  }

  async function pinFromMap(e) {
    const { latitude, longitude } = e.nativeEvent.coordinate;
    setSuggestions([]);
    setMarker({ lat: latitude, lng: longitude, text: null });
    setQuery('Resolving address…');
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json`,
        { headers: { 'User-Agent': 'LeRetard/1.0' } }
      );
      const data = await res.json();
      const address = data.display_name || `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
      setQuery(address);
      setMarker({ lat: latitude, lng: longitude, text: address });
    } catch {
      const fallback = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
      setQuery(fallback);
      setMarker({ lat: latitude, lng: longitude, text: fallback });
    }
  }

  function confirm() {
    if (!marker) return;
    onConfirm(marker);
    setQuery('');
    setMarker(null);
  }

  function close() {
    setQuery('');
    setSuggestions([]);
    setMarker(null);
    setInitialRegion(null);
    setUserCity(null);
    onClose();
  }

  return (
    <Modal visible={visible} animationType="slide">
      <View style={{ flex: 1 }}>
        {initialRegion ? (
          <MapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            initialRegion={initialRegion}
            onPress={pinFromMap}
          >
            {marker && <Marker coordinate={{ latitude: marker.lat, longitude: marker.lng }} />}
          </MapView>
        ) : (
          <View style={[StyleSheet.absoluteFill, mapStyles.mapLoading]}>
            <ActivityIndicator color={C.primary} />
          </View>
        )}

        <SafeAreaView style={mapStyles.overlay} pointerEvents="box-none">
          <View style={mapStyles.searchBar}>
            <TextInput
              style={mapStyles.searchInput}
              placeholder="Search a place..."
              placeholderTextColor={C.textHint}
              value={query}
              onChangeText={handleChange}
              autoCorrect={false}
            />
            {searching
              ? <ActivityIndicator size="small" color={C.textSub} style={{ marginRight: s(12) }} />
              : <TouchableOpacity onPress={close} style={{ marginRight: 12 }}>
                  <Text style={mapStyles.closeBtn}>✕</Text>
                </TouchableOpacity>
            }
          </View>

          {suggestions.length > 0 && (
            <View style={mapStyles.suggestions}>
              {suggestions.map((item, i) => (
                <TouchableOpacity
                  key={item.place_id}
                  style={[mapStyles.suggestion, i < suggestions.length - 1 && mapStyles.suggestionBorder]}
                  onPress={() => pick(item)}
                >
                  <Text style={mapStyles.suggestionText} numberOfLines={2}>{item.display_name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          <View style={mapStyles.bottom} pointerEvents="box-none">
            <TouchableOpacity
              style={[mapStyles.confirmBtn, !marker && mapStyles.confirmDisabled]}
              onPress={confirm}
              disabled={!marker}
            >
              <Text style={mapStyles.confirmText}>Confirm location</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

function formatDateTime(date) {
  return date.toLocaleString([], {
    weekday: 'short', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function CreateMeetupScreen({ session, onBack }) {
  const [form, setForm] = useState({ title: '', punishment: '' });
  const [location, setLocation] = useState(null);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [scheduledAt, setScheduledAt] = useState(null);
  const [tempDate, setTempDate] = useState(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [pickerMode, setPickerMode] = useState('date'); // android: 'date' → 'time'
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  function set(key, value) {
    setForm(prev => ({ ...prev, [key]: value }));
  }

  function openDatePicker() {
    setTempDate(scheduledAt ?? new Date());
    setPickerMode('date');
    setShowDatePicker(true);
  }

  function onDateChange(event, selected) {
    if (!selected || event.type === 'dismissed') {
      setShowDatePicker(false);
      return;
    }
    if (Platform.OS === 'android') {
      if (pickerMode === 'date') {
        setTempDate(selected);
        setPickerMode('time');
      } else {
        setScheduledAt(selected);
        setShowDatePicker(false);
        setPickerMode('date');
      }
    } else {
      setTempDate(selected);
    }
  }

  async function submit() {
    const { title, punishment } = form;
    if (!title.trim() || !location || !scheduledAt || !punishment.trim()) {
      setError('All fields are required.');
      return;
    }

    setLoading(true);
    setError('');

    const { error: dbError } = await supabase.from('meetups').insert({
      title: title.trim(),
      location: location.text,
      lat: location.lat,
      lng: location.lng,
      scheduled_at: scheduledAt.toISOString(),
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
    <>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scrollContainer}>
          <TouchableOpacity onPress={onBack}>
            <Text style={styles.back}>← Back</Text>
          </TouchableOpacity>
          <Text style={styles.title}>New Meetup</Text>

          <Text style={styles.label}>Title</Text>
          <TextInput style={styles.input} placeholder="Friday night drinks" placeholderTextColor={C.textHint}
            value={form.title} onChangeText={v => set('title', v)} />

          <Text style={styles.label}>Location</Text>
          <TouchableOpacity style={[styles.input, styles.locationBtn]} onPress={() => setShowLocationPicker(true)}>
            <Text style={location ? styles.locationText : styles.locationPlaceholder} numberOfLines={2}>
              {location ? location.text : 'Tap to pick on map'}
            </Text>
          </TouchableOpacity>

          <Text style={styles.label}>When</Text>
          <TouchableOpacity style={[styles.input, styles.locationBtn]} onPress={openDatePicker}>
            <Text style={scheduledAt ? styles.locationText : styles.locationPlaceholder}>
              {scheduledAt ? formatDateTime(scheduledAt) : 'Select date & time'}
            </Text>
          </TouchableOpacity>

          {Platform.OS === 'android' && showDatePicker && (
            <DateTimePicker value={tempDate} mode={pickerMode} display="default" onChange={onDateChange} />
          )}

          <Text style={styles.label}>Punishment for latecomers</Text>
          <TextInput style={styles.input} placeholder="First round of drinks" placeholderTextColor={C.textHint}
            value={form.punishment} onChangeText={v => set('punishment', v)} />

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <TouchableOpacity style={styles.button} onPress={submit} disabled={loading}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Create Meetup</Text>}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      <LocationPickerModal
        visible={showLocationPicker}
        onConfirm={(loc) => { setLocation(loc); setShowLocationPicker(false); }}
        onClose={() => setShowLocationPicker(false)}
      />

      {Platform.OS === 'ios' && (
        <Modal visible={showDatePicker} transparent animationType="slide">
          <View style={styles.pickerBackdrop}>
            <View style={styles.pickerSheet}>
              <View style={styles.pickerHeader}>
                <TouchableOpacity onPress={() => setShowDatePicker(false)}>
                  <Text style={styles.pickerCancel}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => { setScheduledAt(tempDate); setShowDatePicker(false); }}>
                  <Text style={styles.pickerDone}>Done</Text>
                </TouchableOpacity>
              </View>
              <DateTimePicker
                value={tempDate}
                mode="datetime"
                display="spinner"
                onChange={onDateChange}
                style={{ width: '100%' }}
              />
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: s(24),
  },
  scrollContainer: {
    backgroundColor: C.bg,
    padding: s(24),
    paddingTop: vs(60),
    flexGrow: 1,
  },
  title: {
    color: C.textMain,
    fontSize: ms(32),
    fontWeight: '700',
    marginBottom: vs(8),
  },
  welcome: {
    color: C.textMain,
    fontSize: ms(24),
    fontWeight: '600',
  },
  sub: {
    color: C.textSub,
    fontSize: ms(14),
    marginBottom: vs(32),
  },
  label: {
    color: C.textSub,
    fontSize: ms(12),
    marginBottom: vs(6),
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  input: {
    width: '100%',
    backgroundColor: C.surface,
    color: C.textMain,
    padding: s(16),
    borderRadius: s(10),
    fontSize: ms(16),
    marginBottom: vs(20),
    borderWidth: 1,
    borderColor: C.border,
  },
  locationBtn: {
    justifyContent: 'center',
  },
  locationText: {
    color: C.textMain,
    fontSize: ms(15),
  },
  locationPlaceholder: {
    color: C.textHint,
    fontSize: ms(15),
  },
  button: {
    width: '100%',
    backgroundColor: C.primary,
    padding: s(16),
    borderRadius: s(10),
    alignItems: 'center',
    marginTop: vs(4),
  },
  buttonText: {
    color: '#fff',
    fontSize: ms(16),
    fontWeight: '600',
  },
  back: {
    color: C.textSub,
    fontSize: ms(15),
    marginBottom: vs(24),
  },
  error: {
    color: C.error,
    marginBottom: vs(12),
    fontSize: ms(13),
  },
  pickerBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  pickerSheet: {
    backgroundColor: C.surface,
    borderTopLeftRadius: s(16),
    borderTopRightRadius: s(16),
    paddingBottom: vs(24),
  },
  pickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: s(16),
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  pickerCancel: {
    color: C.textSub,
    fontSize: ms(16),
  },
  pickerDone: {
    color: C.textMain,
    fontSize: ms(16),
    fontWeight: '600',
  },
});

const homeStyles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: C.bg,
  },
  header: {
    alignItems: 'center',
    paddingHorizontal: s(24),
    paddingTop: vs(48),
    paddingBottom: vs(28),
  },
  avatar: {
    width: s(80),
    height: s(80),
    borderRadius: s(40),
    backgroundColor: C.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    color: '#fff',
    fontSize: ms(32),
    fontWeight: '600',
  },
  username: {
    color: C.textMain,
    fontSize: ms(18),
    fontWeight: '700',
    letterSpacing: -0.2,
    marginTop: vs(14),
  },
  greeting: {
    color: C.textSub,
    fontSize: ms(12),
    marginTop: vs(4),
  },
  divider: {
    height: 1,
    backgroundColor: C.border,
    marginHorizontal: s(24),
    marginTop: vs(4),
    marginBottom: vs(24),
  },
  sectionTitle: {
    color: C.textSub,
    fontSize: ms(11),
    fontWeight: '600',
    letterSpacing: 1.2,
    paddingHorizontal: s(24),
    marginBottom: vs(20),
  },
  emptyState: {
    alignItems: 'center',
    paddingTop: vs(48),
    paddingBottom: vs(120),
  },
  emptyIcon: {
    fontSize: ms(36),
    marginBottom: vs(12),
  },
  emptyText: {
    color: C.textSub,
    fontSize: ms(15),
    fontWeight: '500',
  },
  emptyHint: {
    color: C.textHint,
    fontSize: ms(13),
    marginTop: vs(4),
  },
  fab: {
    position: 'absolute',
    bottom: vs(32),
    right: s(24),
    width: s(56),
    height: s(56),
    borderRadius: s(28),
    backgroundColor: C.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: C.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 6,
  },
  fabIcon: {
    color: '#fff',
    fontSize: ms(26),
    includeFontPadding: false,
  },
});

const mapStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'space-between',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    margin: s(16),
    backgroundColor: C.surface,
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: C.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
  searchInput: {
    flex: 1,
    padding: s(14),
    fontSize: ms(16),
    color: C.textMain,
  },
  closeBtn: {
    color: C.textSub,
    fontSize: ms(16),
    marginRight: s(12),
  },
  suggestions: {
    marginHorizontal: s(16),
    backgroundColor: C.surface,
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: C.border,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
  suggestion: {
    padding: s(14),
  },
  suggestionBorder: {
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  suggestionText: {
    color: C.textMain,
    fontSize: ms(14),
  },
  bottom: {
    padding: s(16),
  },
  confirmBtn: {
    backgroundColor: C.primary,
    padding: s(16),
    borderRadius: s(12),
    alignItems: 'center',
  },
  confirmDisabled: {
    backgroundColor: C.border,
  },
  confirmText: {
    color: '#fff',
    fontSize: ms(16),
    fontWeight: '600',
  },
  mapLoading: {
    backgroundColor: C.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
