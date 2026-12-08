import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, SafeAreaView, StatusBar, Platform, View, ActivityIndicator, BackHandler, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import LogbookView from './components/LogbookView';
import TrendsView from './components/TrendsView';
import NewEntryView from './components/NewEntryView';
import ExportModal from './components/ExportModal';
import ConfigModal from './components/ConfigModal';
import ImportModal, { IMPORT_SOURCES } from './components/ImportModal';
import { getStoredEntries, saveStoredEntries } from './utils/storage';
import { exportLogsToPDF, exportLogsToDOCX } from './utils/exportReport';
import { parseMySugrCsv } from './utils/mySugrImport';
import { parseFreeStyleCsv } from './utils/freeStyleImport';
import { exportBackup, pickAndReadBackup } from './utils/backup';
import { MYSUGR_IMPORT_CUTOFF_KEY } from './constants/theme';
import {
  CONFIG_STORAGE_KEY,
  DEFAULT_CONFIG,
  setupNotifications,
  checkReminders,
  scheduleDailyReminders,
  sendTestNotification,
} from './utils/notifications';

export default function App() {
  const [isReady, setIsReady] = useState(false);
  const [view, setView] = useState('log');
  const [entries, setEntries] = useState([]);
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  const logScrollOffsetRef = useRef(0);
  const logScrollTargetIdRef = useRef(null);

  useEffect(() => {
    let isMounted = true;

    const bootstrap = async () => {
      try {
        const notificationsGranted = await setupNotifications();
        if (!notificationsGranted) {
          Alert.alert(
            'Notifications Disabled',
            'Reminder notifications won\'t show up because notification permission was not granted. Enable it for this app in your device Settings if you want reminders.'
          );
        }

        const loadedEntries = await getStoredEntries();
        if (isMounted) setEntries(loadedEntries || []);

        const savedCfg = await AsyncStorage.getItem(CONFIG_STORAGE_KEY);
        const parsedCfg = savedCfg ? JSON.parse(savedCfg) : DEFAULT_CONFIG;
        if (isMounted) setConfig(parsedCfg);
      } catch (err) {
        console.warn('Bootstrap warning:', err);
      } finally {
        if (isMounted) setIsReady(true);
      }
    };

    bootstrap();

    return () => {
      isMounted = false;
    };
  }, []);

  // Rebuilds the 10 AM daily reminder schedule whenever the data it depends on changes
  // (entries added/edited/deleted, imports, restores, settings), so reminders keep
  // arriving on time even if the app isn't opened for days.
  useEffect(() => {
    if (!isReady) return;
    scheduleDailyReminders(entries, config);
  }, [isReady, entries, config]);

  useEffect(() => {
    const onBackPress = () => {
      if (isExportOpen) {
        setIsExportOpen(false);
        return true;
      }
      if (isConfigOpen) {
        setIsConfigOpen(false);
        return true;
      }
      if (isImportOpen) {
        setIsImportOpen(false);
        return true;
      }
      if (view === 'entry' || view === 'trends') {
        setView('log');
        return true;
      }
      return false;
    };

    const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => subscription.remove();
  }, [view, isExportOpen, isConfigOpen, isImportOpen]);

  const handleSaveConfig = async (newConfig) => {
    try {
      setConfig(newConfig);
      await AsyncStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(newConfig));
    } catch (err) {
      console.warn('Config save error:', err);
    }
  };

  const handleSaveEntry = async (newEntry) => {
    try {
      const existsIndex = entries.findIndex((e) => e.id === newEntry.id);
      let updated;
      if (existsIndex >= 0) {
        updated = [...entries];
        updated[existsIndex] = newEntry;
      } else {
        updated = [newEntry, ...entries];
      }
      setEntries(updated);
      await saveStoredEntries(updated);
      setEditingEntry(null);
      setView('log');
    } catch (err) {
      console.warn('Entry save error:', err);
    }
  };

  const handleDeleteEntry = async (id) => {
    try {
      const updated = entries.filter((e) => e.id !== id);
      setEntries(updated);
      await saveStoredEntries(updated);
    } catch (err) {
      console.warn('Delete error:', err);
    }
  };

  const handleToggleHideEntry = async (id) => {
    try {
      const updated = entries.map((e) => (e.id === id ? { ...e, hidden: !e.hidden } : e));
      setEntries(updated);
      await saveStoredEntries(updated);
    } catch (err) {
      console.warn('Toggle hide error:', err);
    }
  };

  const handleExportPDF = async (startDate, endDate) => {
    const success = await exportLogsToPDF(entries, startDate, endDate);
    if (success) setIsExportOpen(false);
  };

  const handleExportDOCX = async (startDate, endDate) => {
    const success = await exportLogsToDOCX(entries, startDate, endDate);
    if (success) setIsExportOpen(false);
  };

  // Imports readings from a mySugr ("AccuCheck") or FreeStyle ("FreeStyle") CSV export,
  // keeping only those whose log-book date falls in `range` ({ start, end } ISO
  // dates, either may be null). Readings already in the log are skipped.
  const handleImportReadings = async (source, range) => {
    const sourceInfo = IMPORT_SOURCES[source];
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: '*/*' });
      if (picked.canceled || !picked.assets || !picked.assets.length) return;

      const csvText = await new File(picked.assets[0].uri).text();
      const parse = source === 'freestyle' ? parseFreeStyleCsv : parseMySugrCsv;
      const { entries: parsed, skipped, outOfRange } = parse(csvText, config.slotTimeWindows, range);

      if (!parsed.length) {
        Alert.alert(
          'Nothing Imported',
          outOfRange
            ? `No readings found in the selected date range (${outOfRange} outside it).`
            : `Could not find any readings in that file. Make sure it's a ${sourceInfo.short} CSV export.`
        );
        return;
      }

      const existingKeys = new Set(entries.map((e) => `${e.date}|${e.time}|${e.reading}`));
      const now = Date.now();
      const newEntries = [];
      let duplicates = 0;

      parsed.forEach((entry, index) => {
        const key = `${entry.date}|${entry.time}|${entry.reading}`;
        if (existingKeys.has(key)) {
          duplicates++;
          return;
        }
        existingKeys.add(key);
        newEntries.push({ ...entry, id: `${source}_${now}_${index}` });
      });

      if (newEntries.length > 0) {
        const updated = [...newEntries, ...entries];
        setEntries(updated);
        await saveStoredEntries(updated);
      }

      setIsImportOpen(false);
      Alert.alert(
        'Import Complete',
        `Imported ${newEntries.length} new reading${newEntries.length === 1 ? '' : 's'} from ${sourceInfo.short}.` +
          (duplicates ? `
${duplicates} already in the log (skipped).` : '') +
          (outOfRange ? `
${outOfRange} outside the selected date range (skipped).` : '') +
          (skipped ? `
${skipped} row${skipped === 1 ? '' : 's'} could not be read.` : '') +
          (newEntries.length
            ? `

Meal-time slots were guessed from time of day — review and adjust any that look wrong.`
            : '')
      );
    } catch (err) {
      console.warn(`${source} import error:`, err);
      Alert.alert('Import Failed', 'Could not read that file.');
    }
  };

  const handleExportBackup = async () => {
    try {
      const mysugrCutoff = await AsyncStorage.getItem(MYSUGR_IMPORT_CUTOFF_KEY);
      await exportBackup({ entries, config, mysugrCutoff });
    } catch (err) {
      console.warn('Backup export error:', err);
      Alert.alert('Backup Error', 'Could not create the backup file.');
    }
  };

  const handleImportBackup = async () => {
    try {
      const payload = await pickAndReadBackup();
      if (!payload) return;

      Alert.alert(
        'Restore Backup',
        `This will replace all current logs and settings with the backup from ${new Date(payload.exportedAt).toLocaleString()}. This cannot be undone. Continue?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Restore',
            style: 'destructive',
            onPress: async () => {
              try {
                setEntries(payload.entries);
                await saveStoredEntries(payload.entries);

                if (payload.config) {
                  setConfig(payload.config);
                  await AsyncStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(payload.config));
                }

                if (payload.mysugrCutoff) {
                  await AsyncStorage.setItem(MYSUGR_IMPORT_CUTOFF_KEY, payload.mysugrCutoff);
                }

                Alert.alert('Restore Complete', 'Your data has been restored from the backup.');
              } catch (err) {
                console.warn('Backup restore error:', err);
                Alert.alert('Restore Error', 'Could not apply the restored data.');
              }
            },
          },
        ]
      );
    } catch (err) {
      Alert.alert('Restore Error', err.message || 'Could not restore from this backup file.');
    }
  };

  const handleSendTestNotification = async () => {
    await sendTestNotification();
    Alert.alert('Test Sent', 'Check your notification panel now. If nothing shows up, notification permission is likely blocked in your device Settings for this app.');
  };

  const handleCheckRemindersNow = async () => {
    const result = await checkReminders(entries, config);
    Alert.alert(
      result?.fired ? 'Reminder Sent' : 'No Reminder Due',
      result?.reason || 'Unknown.'
    );
  };

  const handleTrendsExportPDF = async (days) => {
    const end = new Date().toISOString().split('T')[0];
    const startObj = new Date();
    startObj.setDate(startObj.getDate() - days);
    const start = startObj.toISOString().split('T')[0];
    await exportLogsToPDF(entries, start, end);
  };

  if (!isReady) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#0D6E5E" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FBF9F4" />

      {view === 'log' && (
        <LogbookView
          entries={entries}
          doctorVisits={config.doctorVisits}
          scrollOffsetRef={logScrollOffsetRef}
          scrollTargetIdRef={logScrollTargetIdRef}
          onOpenExport={() => setIsExportOpen(true)}
          onOpenConfig={() => setIsConfigOpen(true)}
          onGoTrends={() => setView('trends')}
          onOpenEntry={() => {
            logScrollTargetIdRef.current = null;
            setEditingEntry(null);
            setView('entry');
          }}
          onEditEntry={(item) => {
            logScrollTargetIdRef.current = item.id;
            setEditingEntry(item);
            setView('entry');
          }}
          onDeleteEntry={handleDeleteEntry}
          onToggleHideEntry={handleToggleHideEntry}
        />
      )}

      {view === 'trends' && (
        <TrendsView
          entries={entries}
          onExportPDF={handleTrendsExportPDF}
          onGoLog={() => setView('log')}
          onGoEntry={() => {
            setEditingEntry(null);
            setView('entry');
          }}
        />
      )}

      {view === 'entry' && (
        <NewEntryView
          existingEntries={entries}
          editingEntry={editingEntry}
          onSave={handleSaveEntry}
          onCancel={() => {
            setEditingEntry(null);
            setView('log');
          }}
          onOpenImport={() => setIsImportOpen(true)}
        />
      )}

      <ExportModal
        visible={isExportOpen}
        lastDoctorAppointment={config.lastDoctorAppointment}
        onClose={() => setIsExportOpen(false)}
        onExportPDF={handleExportPDF}
        onExportDOCX={handleExportDOCX}
      />

      <ImportModal
        visible={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onImport={handleImportReadings}
      />

      <ConfigModal
        visible={isConfigOpen}
        config={config}
        onClose={() => setIsConfigOpen(false)}
        onSaveConfig={handleSaveConfig}
        onSendTestNotification={handleSendTestNotification}
        onCheckRemindersNow={handleCheckRemindersNow}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FBF9F4',
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 0,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#FBF9F4',
    alignItems: 'center',
    justifyContent: 'center',
  },
});