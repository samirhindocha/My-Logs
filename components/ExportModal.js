import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, Modal, TextInput, TouchableOpacity, Alert, KeyboardAvoidingView } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { parseDDMMYYYY, formatDDMMYYYY } from '../utils/storage';

export default function ExportModal({ visible, lastDoctorAppointment, onClose, onExportPDF, onExportDOCX }) {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Default range: from the last doctor visit if that was within the last 3
  // months, otherwise capped at 3 months back — always through today.
  // Recomputed each time the modal opens so it reflects the current config.
  useEffect(() => {
    if (!visible) return;

    const today = new Date();
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);

    const appointmentDate = lastDoctorAppointment ? new Date(lastDoctorAppointment) : null;
    const defaultStart =
      appointmentDate && !isNaN(appointmentDate.getTime()) && appointmentDate > threeMonthsAgo
        ? appointmentDate
        : threeMonthsAgo;

    setStartDate(formatDDMMYYYY(defaultStart.toISOString().split('T')[0]));
    setEndDate(formatDDMMYYYY(today.toISOString().split('T')[0]));
  }, [visible, lastDoctorAppointment]);

  const resolveRange = () => {
    const start = parseDDMMYYYY(startDate);
    const end = parseDDMMYYYY(endDate);
    if (!start || !end) {
      Alert.alert('Invalid Date', 'Please enter dates in DD-MM-YYYY format.');
      return null;
    }
    return { start, end };
  };

  return (
    <Modal visible={visible} transparent animationType="fade">
      {/* Padding lifts the card above the keyboard so the end date stays visible. */}
      <KeyboardAvoidingView style={styles.modalBackdrop} behavior="padding">
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Export Logs</Text>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose} accessibilityLabel="Close">
              <Feather name="x" size={18} color="#101828" />
            </TouchableOpacity>
          </View>

          <Text style={styles.modalSub}>
            Select date range period (DD-MM-YYYY) to export the table report.
          </Text>

          <Text style={styles.fieldLabel}>Start Date</Text>
          <TextInput
            style={styles.modalInput}
            value={startDate}
            placeholder="DD-MM-YYYY"
            placeholderTextColor="#98A2B3"
            onChangeText={setStartDate}
          />

          <Text style={styles.fieldLabel}>End Date</Text>
          <TextInput
            style={styles.modalInput}
            value={endDate}
            placeholder="DD-MM-YYYY"
            placeholderTextColor="#98A2B3"
            onChangeText={setEndDate}
          />

          {/* Export Action Buttons */}
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[styles.exportBtn, styles.pdfBtn]}
              onPress={() => {
                const range = resolveRange();
                if (range) onExportPDF(range.start, range.end);
              }}
            >
              <Text style={styles.exportBtnText}>Export .PDF</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.exportBtn, styles.docxBtn]}
              onPress={() => {
                const range = resolveRange();
                if (range) onExportDOCX(range.start, range.end);
              }}
            >
              <Text style={styles.exportBtnText}>Export .DOCX</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  closeBtn: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#F4F6F5', alignItems: 'center', justifyContent: 'center' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(16,24,40,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#101828',
  },
  modalClose: {
    fontSize: 18,
    fontWeight: '700',
    color: '#5B6472',
  },
  modalSub: {
    fontSize: 12,
    color: '#5B6472',
    marginBottom: 16,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#5B6472',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  modalInput: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#E3E7E5',
    borderRadius: 12,
    padding: 10,
    fontSize: 14,
    fontWeight: '600',
    // Set explicitly: without it Android uses the system text colour, which is
    // white in dark mode and invisible on this white card.
    color: '#101828',
    marginBottom: 12,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  exportBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pdfBtn: {
    backgroundColor: '#0B7A66',
  },
  docxBtn: {
    backgroundColor: '#101828',
  },
  exportBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13.5,
  },
});