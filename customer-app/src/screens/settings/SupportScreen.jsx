import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import complaintService from "../../services/complaintService";
import bookingService from "../../services/bookingService";
import configService from "../../services/configService";
import { getErrorMessage } from "../../utils/errorMessage";
import {
  Button,
  Card,
  Empty,
  Field,
  Heading,
  Loading,
  Notice,
  Screen,
  Status
} from "../../components/Phase12UI";
import { colors, shadows } from "../../theme/theme";
import { useLanguage } from "../../store/LanguageContext";
import { useAppTheme } from "../../store/ThemeContext";

export default function SupportScreen({ route }) {
  const { t } = useLanguage();
  const { colors: themeColors } = useAppTheme();
  const [supportPhone, setSupportPhone] = useState(route?.params?.supportPhone || "");
  const [supportEmail, setSupportEmail] = useState(route?.params?.supportEmail || "");
  const [bookingId, setBookingId] = useState("");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [complaints, setComplaints] = useState([]);
  const [myBookings, setMyBookings] = useState([]);
  const [bookingPickerVisible, setBookingPickerVisible] = useState(false);
  const [detailModalVisible, setDetailModalVisible] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadComplaints = useCallback(async () => {
    setError("");
    try {
      const result = await complaintService.getMyComplaints({ page: 1, limit: 50 });
      setComplaints(result.complaints || []);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadCustomerBookings = useCallback(async () => {
    setLoadingBookings(true);
    try {
      const res = await bookingService.getMyBookings({ page: 1, limit: 30 });
      const list = res.bookings || res || [];
      setMyBookings(Array.isArray(list) ? list : []);
    } catch (err) {
      // Non-blocking: manual input is still supported
      console.warn("Failed to load customer bookings for dropdown:", err);
    } finally {
      setLoadingBookings(false);
    }
  }, []);

  useEffect(() => {
    configService
      .getPublicConfig()
      .then((config) => {
        setSupportPhone((current) => current || config["system.supportPhone"] || "+91 99999 99999");
        setSupportEmail((current) => current || config["system.supportEmail"] || "support@loadbalbin.com");
      })
      .catch((requestError) => setError(getErrorMessage(requestError)));
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadComplaints();
      loadCustomerBookings();
    }, [loadComplaints, loadCustomerBookings])
  );

  const submitComplaint = async () => {
    if (submitting) return;
    setError("");
    setNotice("");
    if (!subject.trim() || !description.trim()) {
      setError(t("support.validationError"));
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        subject: subject.trim(),
        description: description.trim()
      };
      const trimmedRef = bookingId.trim();
      if (trimmedRef) {
        payload.bookingId = trimmedRef;
        payload.bookingReference = trimmedRef;
      }

      await complaintService.createComplaint(payload);
      setSubject("");
      setDescription("");
      setBookingId("");
      setNotice(t("support.submittedNotice"));
      await loadComplaints();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  };

  const openDetails = (complaint) => {
    setSelectedTicket(complaint);
    setDetailModalVisible(true);
  };

  const getTicketDisplayId = (item) => {
    if (item.ticketId) return item.ticketId;
    if (item._id) return `TKT-${String(item._id).slice(-5).toUpperCase()}`;
    return "TKT-NEW";
  };

  const getBookingDisplayNumber = (item) => {
    return item.bookingReference || item.bookingNumber || item.booking?.bookingId || null;
  };

  return (
    <Screen>
      <Heading
        title={t("support.title")}
        subtitle={t("support.subtitle")}
      />

      {/* SUPPORT DIRECT CONTACT */}
      <Card>
        <Text style={[styles.cardHeaderTitle, { color: themeColors.text }]}>{t("support.contactTitle")}</Text>
        <View style={styles.contactRow}>
          <View style={[styles.contactItem, { backgroundColor: themeColors.surfaceAlt }]}>
            <Ionicons name="call-outline" size={18} color={themeColors.primary} />
            <View>
              <Text style={[styles.contactLabel, { color: themeColors.textMuted }]}>{t("support.helpline")}</Text>
              <Text style={[styles.contactVal, { color: themeColors.text }]}>{supportPhone || "+91 99999 99999"}</Text>
            </View>
          </View>

          <View style={[styles.contactItem, { backgroundColor: themeColors.surfaceAlt }]}>
            <Ionicons name="mail-outline" size={18} color={themeColors.primary} />
            <View>
              <Text style={[styles.contactLabel, { color: themeColors.textMuted }]}>{t("support.email")}</Text>
              <Text style={[styles.contactVal, { color: themeColors.text }]}>{supportEmail || "support@loadbalbin.com"}</Text>
            </View>
          </View>
        </View>
      </Card>

      {/* COMPLAINT SUBMISSION FORM */}
      <Card>
        <Text style={[styles.cardHeaderTitle, { color: themeColors.text }]}>{t("support.submitTitle")}</Text>
        <Text style={[styles.cardHeaderSub, { color: themeColors.textMuted }]}>
          {t("support.submitSub")}
        </Text>

        {/* BOOKING SELECTION HELPER */}
        <View style={styles.bookingSelectSection}>
          <View style={styles.bookingHeaderRow}>
            <Text style={[styles.fieldLabel, { color: themeColors.textMuted }]}>{t("support.bookingNumberOptional")}</Text>
            {myBookings.length > 0 && (
              <Pressable
                style={[styles.pickBookingButton, { backgroundColor: themeColors.surfaceAlt, borderColor: themeColors.line }]}
                onPress={() => setBookingPickerVisible(true)}
              >
                <Ionicons name="list-outline" size={14} color={themeColors.primary} />
                <Text style={[styles.pickBookingText, { color: themeColors.primary }]}>{t("support.selectFromBookings")}</Text>
              </Pressable>
            )}
          </View>

          <Field
            value={bookingId}
            onChangeText={setBookingId}
            placeholder={t("support.bookingPlaceholder")}
            icon={<Ionicons name="barcode-outline" size={18} color={themeColors.textMuted} />}
          />

          {bookingId.trim() ? (
            <View style={[styles.selectedBookingBadge, { backgroundColor: themeColors.surfaceAlt }]}>
              <Ionicons name="checkmark-circle" size={14} color={themeColors.success} />
              <Text style={[styles.selectedBookingText, { color: themeColors.text }]}>
                {t("support.linkedTo")} <Text style={{ fontWeight: "700" }}>{bookingId.trim()}</Text>
              </Text>
              <Pressable onPress={() => setBookingId("")} hitSlop={8}>
                <Ionicons name="close-circle" size={16} color={themeColors.textMuted} />
              </Pressable>
            </View>
          ) : (
            <Text style={[styles.unlinkedHint, { color: themeColors.textMuted }]}>
              {t("support.unlinkedHint")}
            </Text>
          )}
        </View>

        <Field
          label={t("support.subjectLabel")}
          value={subject}
          onChangeText={setSubject}
          placeholder={t("support.subjectPlaceholder")}
          icon={<Ionicons name="alert-circle-outline" size={18} color={themeColors.textMuted} />}
        />

        <Field
          label={t("support.descLabel")}
          value={description}
          onChangeText={setDescription}
          multiline
          placeholder={t("support.descPlaceholder")}
          icon={<Ionicons name="document-text-outline" size={18} color={themeColors.textMuted} />}
        />

        {error ? <Notice message={error} /> : null}
        {notice ? <Notice message={notice} tone="success" /> : null}

        <Button
          title={t("support.submitButton")}
          loading={submitting}
          disabled={!subject.trim() || !description.trim()}
          onPress={submitComplaint}
          style={{ marginTop: 4 }}
        />
      </Card>

      {/* PAST COMPLAINTS HISTORY */}
      <Heading
        title={t("support.myTickets")}
        subtitle={t("support.myTicketsSub")}
        style={{ marginTop: 6 }}
      />

      {loading ? (
        <Loading label={t("support.loadingComplaints")} />
      ) : complaints.length === 0 ? (
        <Empty
          icon="checkmark-circle-outline"
          title={t("support.noComplaintsTitle")}
          detail={t("support.noComplaintsDetail")}
        />
      ) : (
        <View style={styles.complaintList}>
          {complaints.map((item) => {
            const ticketIdText = getTicketDisplayId(item);
            const bookingNumber = getBookingDisplayNumber(item);

            return (
              <Pressable
                key={item._id}
                style={[styles.complaintCard, { backgroundColor: themeColors.surface, borderColor: themeColors.line }, shadows.soft]}
                onPress={() => openDetails(item)}
              >
                {/* TICKET ID & STATUS HEADER */}
                <View style={styles.complaintTopRow}>
                  <View style={[styles.ticketIdBadge, { backgroundColor: themeColors.surfaceAlt }]}>
                    <Ionicons name="pricetag-outline" size={13} color={themeColors.textMuted} />
                    <Text style={[styles.ticketIdText, { color: themeColors.textMuted }]}>{t("support.ticketId")} {ticketIdText}</Text>
                  </View>
                  <Status value={item.status} />
                </View>

                {/* BOOKING NUMBER ROW */}
                <View style={styles.bookingNumberRow}>
                  <Ionicons
                    name={bookingNumber ? "cube-outline" : "information-circle-outline"}
                    size={14}
                    color={bookingNumber ? themeColors.primary : themeColors.textMuted}
                  />
                  {bookingNumber ? (
                    <Text style={[styles.bookingNumberActive, { color: themeColors.text }]}>
                      {t("support.bookingNumber")} <Text style={styles.bookingNumberBold}>{bookingNumber}</Text>
                    </Text>
                  ) : (
                    <Text style={[styles.bookingNumberUnlinked, { color: themeColors.textMuted }]}>{t("support.notLinked")}</Text>
                  )}
                </View>

                {/* SUBJECT */}
                <Text style={[styles.complaintSubject, { color: themeColors.text }]} numberOfLines={1}>
                  {item.subject}
                </Text>

                {/* DESCRIPTION */}
                <Text style={[styles.complaintDesc, { color: themeColors.textMuted }]} numberOfLines={2}>
                  {item.description}
                </Text>

                {/* ADMIN RESPONSE (IF ANY) */}
                {item.adminResponse ? (
                  <View style={[styles.responseBox, { backgroundColor: themeColors.surfaceAlt }]}>
                    <Text style={[styles.responseLabel, { color: themeColors.primary }]}>{t("support.responseReceived")}</Text>
                    <Text style={[styles.responseText, { color: themeColors.text }]} numberOfLines={2}>
                      {item.adminResponse}
                    </Text>
                  </View>
                ) : null}

                {/* FOOTER */}
                <View style={[styles.complaintFooter, { borderTopColor: themeColors.lineLight }]}>
                  <Text style={[styles.complaintDate, { color: themeColors.textMuted }]}>
                    {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : ""}
                  </Text>
                  <Text style={[styles.viewDetailsLink, { color: themeColors.primary }]}>{t("support.viewDetails")}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      {/* BOOKING PICKER MODAL */}
      <Modal
        visible={bookingPickerVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setBookingPickerVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: themeColors.surface }, shadows.medium]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: themeColors.text }]}>{t("support.selectBookingTitle")}</Text>
              <Pressable
                onPress={() => setBookingPickerVisible(false)}
                hitSlop={12}
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={20} color={themeColors.text} />
              </Pressable>
            </View>
            <Text style={[styles.modalSubtitle, { color: themeColors.textMuted }]}>
              {t("support.selectBookingSub")}
            </Text>

            <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={false}>
              {/* CLEAR SELECTION OPTION */}
              <Pressable
                style={[
                  styles.bookingItem,
                  { borderColor: themeColors.line },
                  !bookingId.trim() && [styles.bookingItemSelected, { backgroundColor: themeColors.surfaceAlt, borderColor: themeColors.primary }]
                ]}
                onPress={() => {
                  setBookingId("");
                  setBookingPickerVisible(false);
                }}
              >
                <View style={styles.bookingItemContent}>
                  <Text style={[styles.bookingItemTitle, { color: themeColors.text }]}>{t("support.generalInquiry")}</Text>
                  <Text style={[styles.bookingItemSub, { color: themeColors.textMuted }]}>
                    {t("support.generalInquirySub")}
                  </Text>
                </View>
                {!bookingId.trim() && (
                  <Ionicons name="checkmark-circle" size={18} color={themeColors.primary} />
                )}
              </Pressable>

              {/* BOOKINGS LIST */}
              {myBookings.map((b) => {
                const bId = b.bookingId || b._id;
                const isSelected = bookingId.trim().toUpperCase() === String(bId).trim().toUpperCase();
                return (
                  <Pressable
                    key={b._id}
                    style={[
                      styles.bookingItem,
                      { borderColor: themeColors.line },
                      isSelected && [styles.bookingItemSelected, { backgroundColor: themeColors.surfaceAlt, borderColor: themeColors.primary }]
                    ]}
                    onPress={() => {
                      setBookingId(b.bookingId || String(b._id));
                      setBookingPickerVisible(false);
                    }}
                  >
                    <View style={styles.bookingItemContent}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <Text style={[styles.bookingItemCode, { color: themeColors.text }]}>{b.bookingId || b._id}</Text>
                        <Text style={[styles.bookingItemStatus, { color: themeColors.textMuted }]}>({b.bookingStatus || "pending"})</Text>
                      </View>
                      <Text style={[styles.bookingItemSub, { color: themeColors.textMuted }]} numberOfLines={1}>
                        {b.vehicleType ? b.vehicleType.toUpperCase() : "Delivery"} • {b.createdAt ? new Date(b.createdAt).toLocaleDateString() : ""}
                      </Text>
                    </View>
                    {isSelected && (
                      <Ionicons name="checkmark-circle" size={18} color={themeColors.primary} />
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* TICKET DETAILS MODAL */}
      <Modal
        visible={detailModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setDetailModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.detailModalCard, { backgroundColor: themeColors.surface }, shadows.medium]}>
            {selectedTicket && (
              <>
                <View style={styles.modalHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.modalTitle, { color: themeColors.text }]}>{t("support.ticketDetailsTitle")}</Text>
                    <Text style={[styles.detailTicketId, { color: themeColors.textMuted }]}>
                      {t("support.ticketId")} {getTicketDisplayId(selectedTicket)}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => setDetailModalVisible(false)}
                    hitSlop={12}
                    style={styles.modalCloseBtn}
                  >
                    <Ionicons name="close" size={20} color={themeColors.text} />
                  </Pressable>
                </View>

                <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
                  {/* BOOKING NUMBER BADGE */}
                  <View style={styles.detailSectionBox}>
                    <Text style={[styles.detailSectionLabel, { color: themeColors.textMuted }]}>{t("support.associatedDelivery")}</Text>
                    {getBookingDisplayNumber(selectedTicket) ? (
                      <View style={styles.detailBookingRow}>
                        <Ionicons name="cube-outline" size={16} color={themeColors.primary} />
                        <Text style={[styles.detailBookingVal, { color: themeColors.text }]}>
                          {t("support.bookingNumber")} <Text style={{ fontWeight: "700" }}>{getBookingDisplayNumber(selectedTicket)}</Text>
                        </Text>
                      </View>
                    ) : (
                      <Text style={[styles.bookingNumberUnlinked, { color: themeColors.textMuted }]}>{t("support.notLinked")}</Text>
                    )}
                  </View>

                  {/* STATUS & DATE */}
                  <View style={styles.detailMetaGrid}>
                    <View style={styles.detailMetaItem}>
                      <Text style={[styles.detailSectionLabel, { color: themeColors.textMuted }]}>{t("common.status")}</Text>
                      <Status value={selectedTicket.status} />
                    </View>
                    <View style={styles.detailMetaItem}>
                      <Text style={[styles.detailSectionLabel, { color: themeColors.textMuted }]}>{t("support.submittedOn")}</Text>
                      <Text style={[styles.detailMetaValue, { color: themeColors.text }]}>
                        {selectedTicket.createdAt ? new Date(selectedTicket.createdAt).toLocaleString() : "—"}
                      </Text>
                    </View>
                  </View>

                  {/* SUBJECT */}
                  <View style={styles.detailSectionBox}>
                    <Text style={[styles.detailSectionLabel, { color: themeColors.textMuted }]}>{t("support.subject")}</Text>
                    <Text style={[styles.detailSubjectText, { color: themeColors.text }]}>{selectedTicket.subject}</Text>
                  </View>

                  {/* DESCRIPTION */}
                  <View style={styles.detailSectionBox}>
                    <Text style={[styles.detailSectionLabel, { color: themeColors.textMuted }]}>{t("support.description")}</Text>
                    <Text style={[styles.detailDescText, { color: themeColors.text }]}>{selectedTicket.description}</Text>
                  </View>

                  {/* SUPPORT RESPONSE */}
                  <View style={styles.detailSectionBox}>
                    <Text style={[styles.detailSectionLabel, { color: themeColors.textMuted }]}>{t("support.supportResponse")}</Text>
                    {selectedTicket.adminResponse ? (
                      <View style={[styles.responseBox, { backgroundColor: themeColors.surfaceAlt }]}>
                        <Text style={[styles.responseText, { color: themeColors.text }]}>{selectedTicket.adminResponse}</Text>
                      </View>
                    ) : (
                      <Text style={[styles.detailAwaitingText, { color: themeColors.textMuted }]}>{t("support.awaitingReview")}</Text>
                    )}
                  </View>
                </ScrollView>

                <Button
                  title={t("common.close")}
                  onPress={() => setDetailModalVisible(false)}
                  style={{ marginTop: 14 }}
                />
              </>
            )}
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardHeaderTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700"
  },
  cardHeaderSub: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: -4,
    marginBottom: 4
  },
  contactRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 4
  },
  contactItem: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surfaceAlt,
    borderRadius: 10,
    padding: 10,
    gap: 10
  },
  contactLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "500"
  },
  contactVal: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "700"
  },
  bookingSelectSection: {
    marginBottom: 4
  },
  bookingHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4
  },
  fieldLabel: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "600"
  },
  pickBookingButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: colors.surfaceAlt
  },
  pickBookingText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "600"
  },
  selectedBookingBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginTop: 4,
    marginBottom: 6
  },
  selectedBookingText: {
    flex: 1,
    color: colors.text,
    fontSize: 12
  },
  unlinkedHint: {
    color: colors.textMuted,
    fontSize: 11,
    fontStyle: "italic",
    marginTop: 2,
    marginBottom: 6
  },
  complaintList: {
    gap: 12
  },
  complaintCard: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    gap: 8
  },
  complaintTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8
  },
  ticketIdBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4
  },
  ticketIdText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "600"
  },
  bookingNumberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 2
  },
  bookingNumberActive: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "500"
  },
  bookingNumberBold: {
    fontWeight: "700",
    color: colors.primary
  },
  bookingNumberUnlinked: {
    color: colors.textMuted,
    fontSize: 12,
    fontStyle: "italic"
  },
  complaintSubject: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700"
  },
  complaintDesc: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 18
  },
  responseBox: {
    backgroundColor: colors.successBg,
    borderRadius: 8,
    padding: 10,
    gap: 2,
    borderWidth: 1,
    borderColor: colors.successBorder
  },
  responseLabel: {
    color: colors.successText,
    fontSize: 11,
    fontWeight: "700"
  },
  responseText: {
    color: colors.successText,
    fontSize: 12,
    lineHeight: 16
  },
  complaintFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: colors.lineLight,
    paddingTop: 8,
    marginTop: 2
  },
  complaintDate: {
    color: colors.textMuted,
    fontSize: 11
  },
  viewDetailsLink: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "700"
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16
  },
  modalCard: {
    width: "100%",
    maxHeight: "80%",
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16
  },
  detailModalCard: {
    width: "100%",
    maxWidth: 460,
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 18
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 6
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text
  },
  detailTicketId: {
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: "600",
    marginTop: 2
  },
  modalCloseBtn: {
    padding: 4
  },
  modalSubtitle: {
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: 12
  },
  modalScroll: {
    maxHeight: 320
  },
  bookingItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 12,
    borderRadius: 10,
    backgroundColor: colors.surfaceAlt,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "transparent"
  },
  bookingItemSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.surface
  },
  bookingItemContent: {
    flex: 1,
    gap: 2
  },
  bookingItemTitle: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.text
  },
  bookingItemCode: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.primary
  },
  bookingItemStatus: {
    fontSize: 11,
    color: colors.textMuted,
    textTransform: "uppercase"
  },
  bookingItemSub: {
    fontSize: 11,
    color: colors.textMuted
  },
  detailSectionBox: {
    marginTop: 10
  },
  detailSectionLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.textMuted,
    textTransform: "uppercase",
    marginBottom: 4
  },
  detailBookingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6
  },
  detailBookingVal: {
    fontSize: 13,
    color: colors.primary
  },
  detailMetaGrid: {
    flexDirection: "row",
    gap: 16,
    marginTop: 10
  },
  detailMetaItem: {
    flex: 1
  },
  detailMetaValue: {
    fontSize: 12,
    color: colors.text,
    fontWeight: "500"
  },
  detailSubjectText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.text
  },
  detailDescText: {
    fontSize: 13,
    color: colors.text,
    lineHeight: 18
  },
  detailAwaitingText: {
    fontSize: 12,
    color: colors.textMuted,
    fontStyle: "italic"
  }
});
