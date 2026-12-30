import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, SafeAreaView, StatusBar, Platform, View, ActivityIndicator, BackHandler, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import LogbookView from './components/LogbookView';
import TrendsView from './components/TrendsView';
import NewEntryView from './components/NewEntryView';
import ExportModal from './components/ExportModal';
import SettingsView from './components/SettingsView';
import CarbCounterView, { guessMealSlot } from './components/CarbCounterView';
import ImportModal, { IMPORT_SOURCES } from './components/ImportModal';
import { getStoredEntries, saveStoredEntries } from './utils/storage';
import { exportLogsToPDF, exportLogsToDOCX } from './utils/exportReport';
import { parseMySugrCsv } from './utils/mySugrImport';
import { parseFreeStyleCsv } from './utils/freeStyleImport';
import { exportBackup, pickAndReadBackup } from './utils/backup';
import { exportCarbData, restoreCarbData, loadCarbLog, saveCarbLog } from './utils/carbs';
import { getTargets } from './utils/targets';
import { loadLabRecords, saveLabRecords } from './utils/labs';
import { MYSUGR_IMPORT_CUTOFF_KEY, LAST_IMPORT_KEY } from './constants/theme';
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
  // Bumped after a backup restore so the Settings page re-reads the restored config.
  const [settingsKey, setSettingsKey] = useState(0);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  // { source, ids, at } for the most recent CSV import, so it can be undone.
  const [lastImport, setLastImport] = useState(null);
  // Latest entries for callbacks that outlive a render (e.g. an Alert's Undo button).
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  // The Carbs page's plate lives here so it survives switching pages.
  const [carbPlate, setCarbPlate] = useState([]);
  // Carbs saved without a reading (see utils/carbs.js); some also show in the Logbook.
  const [carbLog, setCarbLog] = useState([]);
  // Lab HbA1c results and weight measurements (see utils/labs.js).
  const [labRecords, setLabRecords] = useState([]);
  const [carbSlot, setCarbSlot] = useState(() => guessMealSlot());
  // Pre-fill for a new reading ({ slot, carbs, meal }), set by "Log with reading".
  const [entryDraft, setEntryDraft] = useState(null);
  // True while the reading form holds the Carbs page's plate: saving it empties the plate.
  const plateSentRef = useRef(false);
  // Page to go back to when the reading form is closed.
  const entryReturnViewRef = useRef('log');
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

        const loadedLabs = await loadLabRecords();
        if (isMounted) setLabRecords(loadedLabs);

        const loadedCarbLog = await loadCarbLog();
        if (isMounted) setCarbLog(loadedCarbLog);

        const savedLastImport = await AsyncStorage.getItem(LAST_IMPORT_KEY);
        if (isMounted && savedLastImport) setLastImport(JSON.parse(savedLastImport));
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
      if (isImportOpen) {
        setIsImportOpen(false);
        return true;
      }
      if (view === 'entry') {
        closeEntry();
        return true;
      }
      if (view === 'trends' || view === 'settings' || view === 'carbs') {
        setView('log');
        return true;
      }
      return false;
    };

    const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => subscription.remove();
  }, [view, isExportOpen, isImportOpen]);

  // Opens the reading form. `entry` edits an existing reading; `draft` pre-fills a new one.
  const openEntry = ({ entry = null, draft = null, fromPlate = false } = {}) => {
    entryReturnViewRef.current = view === 'entry' ? 'log' : view;
    plateSentRef.current = fromPlate;
    setEditingEntry(entry);
    setEntryDraft(draft);
    setView('entry');
  };

  const closeEntry = () => {
    plateSentRef.current = false;
    setEditingEntry(null);
    setEntryDraft(null);
    setView(entryReturnViewRef.current || 'log');
  };

  // "Log N g with reading" on the Carbs page: adds the plate to today's
  // reading for the chosen slot if there is one, otherwise starts a new one.
  const handleLogCarbsWithReading = (total) => {
    const today = new Date().toISOString().split('T')[0];
    const existing = entries.find((e) => e.date === today && e.slot === carbSlot);
    if (existing) {
      openEntry({ entry: { ...existing, carbs: total, meal: carbPlate }, fromPlate: true });
    } else {
      openEntry({ draft: { slot: carbSlot, carbs: total, meal: carbPlate }, fromPlate: true });
    }
  };

  const handleChangeCarbLog = async (next) => {
    try {
      await saveCarbLog(next);
      setCarbLog(next);
      return true;
    } catch (err) {
      console.warn('Carb log save error:', err);
      Alert.alert('Save Failed', 'Could not update your saved carbs.');
      return false;
    }
  };

  const handleAddLabRecord = async (record) => {
    try {
      const updated = [record, ...labRecords];
      setLabRecords(updated);
      await saveLabRecords(updated);
    } catch (err) {
      console.warn('Lab record save error:', err);
      Alert.alert('Save Failed', 'Could not save this record.');
    }
  };

  const handleDeleteLabRecord = async (id) => {
    try {
      const updated = labRecords.filter((r) => r.id !== id);
      setLabRecords(updated);
      await saveLabRecords(updated);
    } catch (err) {
      console.warn('Lab record delete error:', err);
    }
  };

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
      if (plateSentRef.current) {
        setCarbPlate([]);
        setCarbSlot(guessMealSlot());
      }
      plateSentRef.current = false;
      setEditingEntry(null);
      setEntryDraft(null);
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

  // Parses a picked mySugr ("AccuCheck") or FreeStyle CSV for the import
  // sheet's preview, keeping only readings whose log-book date falls in
  // `range` ({ start, end } ISO dates, either may be null) and that aren't
  // already in the log. Nothing is saved here — see commitImport.
  const analyzeImport = (source, range, csvText) => {
    const parse = source === 'freestyle' ? parseFreeStyleCsv : parseMySugrCsv;
    const { entries: parsed, skipped, outOfRange } = parse(csvText, config.slotTimeWindows, range);

    const existingKeys = new Set(entries.map((e) => `${e.date}|${e.time}|${e.reading}`));
    const fresh = [];
    let duplicates = 0;
    parsed.forEach((entry) => {
      const key = `${entry.date}|${entry.time}|${entry.reading}`;
      if (existingKeys.has(key)) {
        duplicates++;
        return;
      }
      existingKeys.add(key);
      fresh.push(entry);
    });

    return { entries: fresh, duplicates, outOfRange, skipped };
  };

  // Removes the readings a given import added (any the user has since deleted
  // are simply gone already) and forgets that import.
  const removeImported = async (record) => {
    try {
      const idSet = new Set(record.ids);
      const current = entriesRef.current;
      const remaining = current.filter((e) => !idSet.has(e.id));
      const removed = current.length - remaining.length;

      setEntries(remaining);
      await saveStoredEntries(remaining);
      setLastImport(null);
      await AsyncStorage.removeItem(LAST_IMPORT_KEY);

      Alert.alert('Import Undone', `Removed ${removed} imported reading${removed === 1 ? '' : 's'}.`);
    } catch (err) {
      console.warn('Undo import error:', err);
      Alert.alert('Undo Failed', 'Could not undo the last import.');
    }
  };

  // Saves the readings from a previewed import (analyzeImport's result) and
  // remembers them as the last import so they can be undone.
  const commitImport = async (source, result) => {
    const sourceInfo = IMPORT_SOURCES[source];
    try {
      const now = Date.now();
      const newEntries = result.entries.map((entry, index) => ({ ...entry, id: `${source}_${now}_${index}` }));
      if (!newEntries.length) return;

      const updated = [...newEntries, ...entries];
      setEntries(updated);
      await saveStoredEntries(updated);

      const record = { source, ids: newEntries.map((e) => e.id), at: now };
      setLastImport(record);
      await AsyncStorage.setItem(LAST_IMPORT_KEY, JSON.stringify(record));

      setIsImportOpen(false);
      Alert.alert(
        'Import Complete',
        `Imported ${newEntries.length} new reading${newEntries.length === 1 ? '' : 's'} from ${sourceInfo.short}.` +
          (result.duplicates ? `\n${result.duplicates} already in the log (skipped).` : '') +
          (result.outOfRange ? `\n${result.outOfRange} outside the selected date range (skipped).` : '') +
          (result.skipped ? `\n${result.skipped} row${result.skipped === 1 ? '' : 's'} could not be read.` : '') +
          '\n\nMeal-time slots were guessed from time of day — review and adjust any that look wrong.',
        [
          { text: 'Undo', style: 'destructive', onPress: () => removeImported(record) },
          { text: 'OK' },
        ]
      );
    } catch (err) {
      console.warn(`${source} import error:`, err);
      Alert.alert('Import Failed', 'Could not save the imported readings.');
    }
  };

  // What the import sheet shows about the last import: only readings from it
  // that are still in the log count.
  const lastImportIds = lastImport ? new Set(lastImport.ids) : null;
  const lastImportSummary = lastImport
    ? {
        source: lastImport.source,
        at: lastImport.at,
        count: entries.filter((e) => lastImportIds.has(e.id)).length,
      }
    : null;

  const handleUndoLastImport = () => {
    if (!lastImport || !lastImportSummary) return;
    const { count } = lastImportSummary;
    const sourceInfo = IMPORT_SOURCES[lastImport.source];
    Alert.alert(
      'Undo Last Import',
      `Remove the ${count} reading${count === 1 ? '' : 's'} added by the last ${sourceInfo?.short || ''} import on ${new Date(lastImport.at).toLocaleString()}? Any edits you made to them will be lost too.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => removeImported(lastImport) },
      ]
    );
  };

  const handleExportBackup = async () => {
    try {
      const mysugrCutoff = await AsyncStorage.getItem(MYSUGR_IMPORT_CUTOFF_KEY);
      const carbData = await exportCarbData();
      await exportBackup({ entries, config, mysugrCutoff, carbData, labRecords });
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

                if (payload.carbData) await restoreCarbData(payload.carbData);
                setCarbLog(await loadCarbLog());

                // Backups made before lab records existed have none: keep the current ones then.
                if (Array.isArray(payload.labRecords)) {
                  setLabRecords(payload.labRecords);
                  await saveLabRecords(payload.labRecords);
                }

                // Reload the Settings page (if open) from the restored config.
                setSettingsKey((k) => k + 1);

                // The restored log has its own history; the last import no longer applies.
                setLastImport(null);
                await AsyncStorage.removeItem(LAST_IMPORT_KEY);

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

  const targets = getTargets(config);

  if (!isReady) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#0B7A66" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#F4F6F5" />

      {view === 'log' && (
        <LogbookView
          entries={entries}
          carbLog={carbLog}
          onChangeCarbLog={handleChangeCarbLog}
          doctorVisits={config.doctorVisits}
          targets={targets}
          scrollOffsetRef={logScrollOffsetRef}
          scrollTargetIdRef={logScrollTargetIdRef}
          onOpenExport={() => setIsExportOpen(true)}
          onNavigate={setView}
          onOpenEntry={() => {
            logScrollTargetIdRef.current = null;
            openEntry();
          }}
          onEditEntry={(item) => {
            logScrollTargetIdRef.current = item.id;
            openEntry({ entry: item });
          }}
          onDeleteEntry={handleDeleteEntry}
          onToggleHideEntry={handleToggleHideEntry}
        />
      )}

      {view === 'trends' && (
        <TrendsView
          entries={entries}
          labRecords={labRecords}
          targets={targets}
          onAddLabRecord={handleAddLabRecord}
          onDeleteLabRecord={handleDeleteLabRecord}
          onExportPDF={handleTrendsExportPDF}
          onNavigate={setView}
          onGoEntry={() => openEntry()}
        />
      )}

      {view === 'carbs' && (
        <CarbCounterView
          mode="tab"
          items={carbPlate}
          onChangeItems={setCarbPlate}
          slot={carbSlot}
          onChangeSlot={setCarbSlot}
          carbRatio={config.carbRatio}
          onNavigate={setView}
          onAdd={() => openEntry()}
          onLogWithReading={handleLogCarbsWithReading}
          carbLog={carbLog}
          onChangeCarbLog={handleChangeCarbLog}
        />
      )}

      {view === 'entry' && (
        <NewEntryView
          existingEntries={entries}
          editingEntry={editingEntry}
          draft={entryDraft}
          targets={targets}
          carbRatio={config.carbRatio}
          onSave={handleSaveEntry}
          onCancel={closeEntry}
          onOpenImport={() => setIsImportOpen(true)}
        />
      )}

      {view === 'settings' && (
        <SettingsView
          key={settingsKey}
          config={config}
          onNavigate={setView}
          onAdd={() => openEntry()}
          onSaveConfig={handleSaveConfig}
          onSendTestNotification={handleSendTestNotification}
          onCheckRemindersNow={handleCheckRemindersNow}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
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
        analyzeImport={analyzeImport}
        onConfirmImport={commitImport}
        lastImport={lastImportSummary && lastImportSummary.count > 0 ? lastImportSummary : null}
        onUndoLastImport={handleUndoLastImport}
      />

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4F6F5',
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 0,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#F4F6F5',
    alignItems: 'center',
    justifyContent: 'center',
  },
});