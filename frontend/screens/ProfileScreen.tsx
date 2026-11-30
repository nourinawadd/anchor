import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Platform } from 'react-native';
import { NavProps } from '../App';
import Card from '../components/Card';
import GlassBackdrop from '../components/GlassBackdrop';
import { useResponsive } from '../utils/responsive';

export default function ProfileScreen({ nav }: { nav: NavProps }) {
  const { sidePadding } = useResponsive();
  const { user } = nav;
  const initial = user.name.charAt(0).toUpperCase();

  const memberSince = user.createdAt
    ? new Date(user.createdAt).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    : '—';

  return (
    <View style={styles.root}>
      <GlassBackdrop />
      <ScrollView style={styles.screen} contentContainerStyle={[styles.container, { paddingHorizontal: 20 + sidePadding }]}>

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.menuBtn} onPress={nav.openDrawer}>
          <View style={styles.menuLine} />
          <View style={styles.menuLine} />
          <View style={styles.menuLine} />
        </TouchableOpacity>
        <Text style={styles.title}>Profile</Text>
        <View style={styles.headerSpacer} />
      </View>

      {/* Avatar */}
      <View style={styles.avatarSection}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initial}</Text>
        </View>
        <Text style={styles.name}>{user.name}</Text>
        {user.email ? <Text style={styles.email}>{user.email}</Text> : null}
      </View>

      {/* Info Cards */}
      <Text style={styles.sectionLabel}>ACCOUNT INFO</Text>

      <Card padding={0} style={styles.card}>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Full Name</Text>
          <Text style={styles.infoValue}>{user.name}</Text>
        </View>
        <View style={styles.rowDivider} />
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Email</Text>
          <Text style={styles.infoValue}>{user.email || '—'}</Text>
        </View>
        <View style={styles.rowDivider} />
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Member Since</Text>
          <Text style={styles.infoValue}>{memberSince}</Text>
        </View>
      </Card>

      {/* Change password — password accounts only (hidden for social-only) */}
      {user.hasPassword && (
        <TouchableOpacity style={styles.changePwBtn} onPress={() => nav.navigate('ChangePassword')}>
          <Text style={styles.changePwText}>Change Password</Text>
        </TouchableOpacity>
      )}

      {/* Logout */}
      <TouchableOpacity style={styles.logoutBtn} onPress={nav.requestSignOut}>
        <Text style={styles.logoutText}>Log Out</Text>
      </TouchableOpacity>

      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F4f4f4' },
  screen: { flex: 1, backgroundColor: 'transparent' },
  container: { padding: 20, paddingTop: Platform.OS === 'ios' ? 60 : 44, paddingBottom: 48 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 },
  menuBtn: { width: 40, height: 40, justifyContent: 'center' },
  menuLine: { width: 22, height: 2.5, backgroundColor: '#313852', borderRadius: 2, marginBottom: 5 },
  title: { fontSize: 20, fontWeight: '700', color: '#313852' },
  headerSpacer: { width: 40 },
  avatarSection: { alignItems: 'center', marginBottom: 30 },
  avatar: {
    width: 82, height: 82, borderRadius: 41,
    backgroundColor: '#313852', justifyContent: 'center',
    alignItems: 'center', marginBottom: 14,
  },
  avatarText: { color: '#fff', fontSize: 32, fontWeight: '700' },
  name: { fontSize: 22, fontWeight: '700', color: '#313852', marginBottom: 4 },
  email: { fontSize: 14, color: '#2F2F2F' },
  sectionLabel: {
    fontSize: 11, fontWeight: '600', color: '#2F2F2F',
    letterSpacing: 1.2, marginBottom: 10, marginTop: 4,
  },
  // Card surfaces are now the frosted glass <Card>; these keep only radius +
  // spacing/alignment (the glass owns the fill and padding).
  card: { borderRadius: 14, marginBottom: 20, overflow: 'hidden' },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
  rowDivider: { height: 1, backgroundColor: '#C3CAD4', marginHorizontal: 16 },
  infoLabel: { fontSize: 14, color: '#2F2F2F', fontWeight: '500' },
  infoValue: { fontSize: 14, color: '#313852', fontWeight: '600' },
  changePwBtn: {
    borderRadius: 14, paddingVertical: 16, alignItems: 'center',
    borderWidth: 1.5, borderColor: '#313852', backgroundColor: '#fff', marginBottom: 12,
  },
  changePwText: { color: '#313852', fontSize: 16, fontWeight: '600' },
  logoutBtn: {
    borderRadius: 14, paddingVertical: 16, alignItems: 'center',
    borderWidth: 1.5, borderColor: '#ff0000', backgroundColor: '#fff',
  },
  logoutText: { color: '#ff0000', fontSize: 16, fontWeight: '600' },
});
