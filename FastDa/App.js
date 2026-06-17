import { StatusBar } from 'expo-status-bar';
import { useState, useEffect, useRef } from 'react';
import {
  StyleSheet, Text, TextInput, TouchableOpacity,
  View, ActivityIndicator, ScrollView, KeyboardAvoidingView,
  Platform, Modal, SafeAreaView, Dimensions, FlatList,
} from 'react-native';

const { width: W, height: H } = Dimensions.get('window');
const BW = 390;
const BH = 844;
const s  = (n) => Math.round((W / BW) * n);
const vs = (n) => Math.round((H / BH) * n);
const ms = (n, f = 0.5) => Math.round(n + (s(n) - n) * f);

const C = {
  bg:       '#E8F7F5',   // light mint background
  surface:  '#FFFFFF',   // inputs, cards
  border:   '#B2DDD8',   // borders, dividers
  primary:  '#1A9E90',   // avatar, buttons, FAB
  textMain: '#0C1F1D',   // headings and body
  textSub:  '#5A9E98',   // secondary / labels
  textHint: '#8CCCC8',   // placeholders / hints
  error:    '#C0392B',
};

const CARD_WIDTH = W - s(48); // s(24) margin each side, one card fills the view
const CARD_GAP   = s(16);
const CARD_SNAP  = CARD_WIDTH + CARD_GAP;
const CARD_HEIGHT = vs(200);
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
  const [meetups, setMeetups] = useState([]);
  const [loadingMeetups, setLoadingMeetups] = useState(false);
  const [cardIndex, setCardIndex] = useState(0);
  const [stats, setStats] = useState({ hosted: 0, onTime: 0, late: 0 });

  useEffect(() => {
    (async () => {
      const deviceId = await SecureStore.getItemAsync('deviceId');
      const storedUsername = await SecureStore.getItemAsync('username');
      if (deviceId && storedUsername) setSession({ deviceId, username: storedUsername });
      setLoading(false);
    })();
  }, []);

  useEffect(() => {
    if (!session) return;
    fetchMeetups();
    fetchStats();
  }, [session]);

  async function fetchMeetups() {
    setLoadingMeetups(true);
    const { data } = await supabase
      .from('meetups')
      .select('*')
      .eq('created_by', session.deviceId)
      .eq('status', 'upcoming')
      .order('scheduled_at', { ascending: true });
    setMeetups(data || []);
    setLoadingMeetups(false);
  }

  async function fetchStats() {
    const [{ count: hosted }, { data: rows }] = await Promise.all([
      supabase.from('meetups').select('*', { count: 'exact', head: true }).eq('created_by', session.deviceId),
      supabase.from('participants').select('status').eq('user_id', session.deviceId),
    ]);
    const onTime = (rows || []).filter(p => p.status === 'on-time').length;
    const late   = (rows || []).filter(p => p.status === 'late').length;
    setStats({ hosted: hosted || 0, onTime, late });
  }

  if (loading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator color={C.primary} />
        <StatusBar style="dark" />
      </View>
    );
  }

  if (!session) return <OnboardingScreen onSession={setSession} />;
  if (screen === 'createMeetup') return (
    <CreateMeetupScreen
      session={session}
      onBack={() => { setScreen('home'); fetchMeetups(); }}
    />
  );

  return (
    <SafeAreaView style={homeStyles.screen}>
      <StatusBar style="dark" />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: vs(100) }}>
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

        {loadingMeetups ? (
          <ActivityIndicator color={C.primary} style={{ marginTop: vs(40) }} />
        ) : meetups.length === 0 ? (
          <View style={homeStyles.emptyState}>
            <Text style={homeStyles.emptyIcon}>🗓</Text>
            <Text style={homeStyles.emptyText}>No meetups scheduled</Text>
            <Text style={homeStyles.emptyHint}>Create one with the button below</Text>
          </View>
        ) : (
          <View>
            <FlatList
              data={meetups}
              keyExtractor={item => item.id}
              renderItem={({ item }) => <MeetupCard meetup={item} />}
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={CARD_SNAP}
              snapToAlignment="start"
              decelerationRate="fast"
              contentContainerStyle={homeStyles.carousel}
              style={{ flexGrow: 0 }}
              scrollEnabled
              onMomentumScrollEnd={e => {
                setCardIndex(Math.round(e.nativeEvent.contentOffset.x / CARD_SNAP));
              }}
            />
            {meetups.length > 1 && (
              <View style={homeStyles.dots}>
                {meetups.map((_, i) => (
                  <View key={i} style={[homeStyles.dot, i === cardIndex && homeStyles.dotActive]} />
                ))}
              </View>
            )}
          </View>
        )}

        <StatsSection stats={stats} />
      </ScrollView>

      <TouchableOpacity style={homeStyles.fab} onPress={() => setScreen('createMeetup')}>
        <Text style={homeStyles.fabIcon}>＋</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const RANKS = [
  { min: 0,  icon: '🌱', title: 'Newbie',  color: C.textHint },
  { min: 1,  icon: '🎯', title: 'Rookie',  color: C.textSub  },
  { min: 5,  icon: '🔥', title: 'Regular', color: C.primary  },
  { min: 15, icon: '🏆', title: 'Legend',  color: '#E5A020'  },
];

function getRank(hosted) {
  return [...RANKS].reverse().find(r => hosted >= r.min) || RANKS[0];
}

function StatsSection({ stats }) {
  const { hosted, onTime, late } = stats;
  const total = onTime + late;
  const score = total === 0 ? '—' : `${Math.round((onTime / total) * 100)}%`;
  const rank = getRank(hosted);

  const tiles = [
    { icon: '🗓', value: hosted, label: 'Hosted'  },
    { icon: '✅', value: onTime, label: 'On Time' },
    { icon: '😅', value: late,   label: 'Late'    },
    { icon: '🎯', value: score,  label: 'Score'   },
  ];

  return (
    <View style={statStyles.section}>
      <View style={statStyles.header}>
        <Text style={statStyles.sectionTitle}>YOUR STATS</Text>
        <View style={[statStyles.rankBadge, { borderColor: rank.color }]}>
          <Text style={statStyles.rankIcon}>{rank.icon}</Text>
          <Text style={[statStyles.rankTitle, { color: rank.color }]}>{rank.title}</Text>
        </View>
      </View>
      <View style={statStyles.grid}>
        {tiles.map(t => (
          <View key={t.label} style={statStyles.tile}>
            <Text style={statStyles.tileIcon}>{t.icon}</Text>
            <Text style={statStyles.tileValue}>{t.value}</Text>
            <Text style={statStyles.tileLabel}>{t.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function useCountdown(target) {
  const [diff, setDiff] = useState(target - Date.now());
  useEffect(() => {
    const id = setInterval(() => setDiff(target - Date.now()), 1000);
    return () => clearInterval(id);
  }, [target]);
  return diff;
}

function formatCountdown(ms) {
  if (ms <= 0) return 'Now!';
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function MeetupCard({ meetup }) {
  const target = new Date(meetup.scheduled_at).getTime();
  const diff = useCountdown(target);
  const timeStr = new Date(target).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <View style={cardStyles.card}>
      {/* Left — countdown */}
      <View style={cardStyles.left}>
        <Text style={cardStyles.countdownLabel}>Starts in</Text>
        <Text style={cardStyles.countdown} numberOfLines={1}>{formatCountdown(diff)}</Text>
        <Text style={cardStyles.atLabel}>At</Text>
        <Text style={cardStyles.atTime}>{timeStr}</Text>
      </View>

      <View style={cardStyles.vDivider} />

      {/* Right — details */}
      <View style={cardStyles.right}>
        <Text style={cardStyles.title} numberOfLines={2}>{meetup.title}</Text>
        <View style={cardStyles.detailRow}>
          <Text style={cardStyles.detailIcon}>📍</Text>
          <Text style={cardStyles.detailText} numberOfLines={2}>{meetup.location}</Text>
        </View>
        <View style={cardStyles.detailRow}>
          <Text style={cardStyles.detailIcon}>⚡</Text>
          <Text style={cardStyles.detailText} numberOfLines={2}>{meetup.punishment}</Text>
        </View>
      </View>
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
  carousel: {
    paddingHorizontal: s(24),
    gap: CARD_GAP,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: s(6),
    marginTop: vs(14),
  },
  dot: {
    width: s(6),
    height: s(6),
    borderRadius: s(3),
    backgroundColor: C.border,
  },
  dotActive: {
    width: s(18),
    backgroundColor: C.primary,
    borderRadius: s(3),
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
    shadowOpacity: 0.6,
    shadowRadius: 12,
    elevation: 6,
  },
  fabIcon: {
    color: '#fff',
    fontSize: ms(26),
    includeFontPadding: false,
  },
});

const cardStyles = StyleSheet.create({
  card: {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    backgroundColor: C.primary,
    borderRadius: s(20),
    flexDirection: 'row',
    overflow: 'hidden',
    shadowColor: C.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 6,
  },
  left: {
    width: '42%',
    padding: s(20),
    justifyContent: 'center',
  },
  countdownLabel: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: ms(11),
    marginBottom: vs(4),
  },
  countdown: {
    color: '#fff',
    fontSize: ms(34),
    fontWeight: '700',
    letterSpacing: -1,
    marginBottom: vs(14),
  },
  atLabel: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: ms(11),
    marginBottom: vs(3),
  },
  atTime: {
    color: '#fff',
    fontSize: ms(16),
    fontWeight: '600',
  },
  vDivider: {
    width: 1,
    backgroundColor: 'rgba(255,255,255,0.2)',
    marginVertical: s(20),
  },
  right: {
    flex: 1,
    padding: s(20),
    justifyContent: 'center',
    gap: vs(10),
  },
  title: {
    color: '#fff',
    fontSize: ms(17),
    fontWeight: '700',
    letterSpacing: -0.3,
    marginBottom: vs(4),
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: s(7),
  },
  detailIcon: {
    fontSize: ms(13),
    lineHeight: ms(19),
  },
  detailText: {
    flex: 1,
    color: 'rgba(255,255,255,0.75)',
    fontSize: ms(13),
    lineHeight: ms(19),
  },
});

const statStyles = StyleSheet.create({
  section: {
    paddingHorizontal: s(24),
    marginTop: vs(28),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: vs(14),
  },
  sectionTitle: {
    color: C.textSub,
    fontSize: ms(11),
    fontWeight: '600',
    letterSpacing: 1.2,
  },
  rankBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(5),
    borderWidth: 1,
    borderRadius: s(20),
    paddingHorizontal: s(10),
    paddingVertical: vs(4),
  },
  rankIcon: {
    fontSize: ms(13),
  },
  rankTitle: {
    fontSize: ms(12),
    fontWeight: '700',
  },
  grid: {
    flexDirection: 'row',
    gap: s(10),
  },
  tile: {
    flex: 1,
    backgroundColor: C.surface,
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: C.border,
    paddingVertical: vs(14),
    alignItems: 'center',
    gap: vs(4),
    shadowColor: C.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 6,
    elevation: 2,
  },
  tileIcon: {
    fontSize: ms(20),
  },
  tileValue: {
    color: C.textMain,
    fontSize: ms(20),
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  tileLabel: {
    color: C.textSub,
    fontSize: ms(10),
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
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
