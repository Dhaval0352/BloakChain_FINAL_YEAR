import React, { useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useAppStore } from '../../store/appStore';
import { useTheme } from '../../theme/ThemeContext';
import { SealBadge } from '../../components/SealBadge';
import { Button } from '../../components/Button';
import { Clock } from 'lucide-react-native';

export const PendingApprovalScreen = () => {
  const { user, refreshUser, logout } = useAppStore();
  const { colors } = useTheme();
  const [checking, setChecking] = useState(false);

  const handleCheckStatus = async () => {
    setChecking(true);
    try {
      await refreshUser();
    } finally {
      setChecking(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.content}>
        <SealBadge size={92}>
          <Clock size={34} color="#1A1300" strokeWidth={2.5} />
        </SealBadge>

        <Text style={[styles.title, { color: colors.text }]}>Pending Approval</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Your manufacturer account has been created but requires admin approval before you can access the portal.
        </Text>

        {user?.companyName ? (
          <View style={[styles.infoPill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.infoText, { color: colors.textSecondary }]}>
              {user.companyName} • {user.email}
            </Text>
          </View>
        ) : null}

        {checking ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 32 }} />
        ) : (
          <Button
            title="Check Approval Status"
            onPress={handleCheckStatus}
            style={{ marginTop: 32 }}
          />
        )}

        <Button
          title="Log Out"
          variant="outline"
          onPress={logout}
          style={{ marginTop: 8 }}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    marginTop: 24,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15,
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 22,
    paddingHorizontal: 16,
  },
  infoPill: {
    marginTop: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  infoText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
