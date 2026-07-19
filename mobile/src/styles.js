import { Platform, StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#f8fafc'
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f8fafc'
  },
  authScreen: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#d9fdd3'
  },
  panel: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    gap: 14,
    padding: 28,
    borderRadius: 8,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#d8e3df',
    ...Platform.select({
      ios: {
        shadowColor: '#111b21',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.12,
        shadowRadius: 24
      },
      android: {
        elevation: 5
      }
    })
  },
  brandMark: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#008069'
  },
  brandMarkText: {
    color: '#ffffff',
    fontWeight: '800'
  },
  title: {
    fontSize: 30,
    fontWeight: '800',
    color: '#111b21'
  },
  segmented: {
    flexDirection: 'row',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#cbd5df',
    overflow: 'hidden'
  },
  segment: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: '#f7fafc'
  },
  segmentActive: {
    backgroundColor: '#008069'
  },
  segmentText: {
    color: '#334155',
    fontWeight: '600'
  },
  segmentTextActive: {
    color: '#ffffff'
  },
  input: {
    minHeight: 46,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#d8e3df',
    backgroundColor: '#ffffff',
    color: '#111b21'
  },
  primaryButton: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#008069'
  },
  primaryButtonText: {
    color: '#ffffff',
    fontWeight: '800'
  },
  secondaryButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#e7f6f2',
    borderWidth: 1,
    borderColor: '#b9dfd7'
  },
  secondaryButtonText: {
    color: '#006d5b',
    fontWeight: '800'
  },
  devCode: {
    color: '#64748b',
    fontSize: 13,
    fontWeight: '600'
  },
  buttonDisabled: {
    opacity: 0.72
  },
  app: {
    flex: 1,
    backgroundColor: '#f8fafc'
  },
  appDark: {
    backgroundColor: '#0b141a'
  },
  header: {
    minHeight: 76,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0'
  },
  surfaceDark: {
    backgroundColor: '#111b21',
    borderColor: '#1f2c33',
    borderBottomColor: '#1f2c33',
    borderTopColor: '#1f2c33'
  },
  headerIdentity: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  headerText: {
    flex: 1,
    minWidth: 0
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0f172a'
  },
  headerSubtitle: {
    color: '#64748b',
    fontSize: 12
  },
  statusLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#f59e0b'
  },
  statusDotOnline: {
    backgroundColor: '#16a34a'
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8
  },
  iconButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#f1f5f9'
  },
  iconButtonDark: {
    backgroundColor: '#1f2c33'
  },
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: '#d8f3ec',
    borderWidth: 1,
    borderColor: '#a7e4d8'
  },
  avatarImage: {
    width: '100%',
    height: '100%'
  },
  avatarGroup: {
    backgroundColor: '#dcfce7',
    borderColor: '#bbf7d0'
  },
  avatarText: {
    color: '#0f5d55',
    fontSize: 14,
    fontWeight: '800'
  },
  avatarTextSmall: {
    fontSize: 12
  },
  avatarStatus: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#ffffff',
    backgroundColor: '#94a3b8'
  },
  avatarStatusOnline: {
    backgroundColor: '#16a34a'
  },
  sidebar: {
    flex: 1
  },
  sidebarContent: {
    padding: 14,
    paddingBottom: 24
  },
  settingsHeader: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8
  },
  settingsTitle: {
    color: '#0f172a',
    fontSize: 22,
    fontWeight: '800'
  },
  mobileProfileCard: {
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#dbe4f0'
  },
  profilePreview: {
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#f7fbfa'
  },
  profileMeta: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 4
  },
  qrShare: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8
  },
  qrGrid: {
    width: 84,
    height: 84,
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 6,
    borderRadius: 8,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#dbe4f0'
  },
  qrCell: {
    width: 12,
    height: 12,
    borderRadius: 2,
    backgroundColor: '#dbe4f0'
  },
  qrCellFilled: {
    backgroundColor: '#0f5d55'
  },
  settingCard: {
    gap: 2,
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#dbe4f0'
  },
  settingSwitchRow: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 4
  },
  settingOptionRow: {
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 4
  },
  settingSwitchIcon: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#e7f5f1'
  },
  settingSwitchTitle: {
    color: '#0f172a',
    fontSize: 15,
    fontWeight: '800'
  },
  optionPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8
  },
  optionPill: {
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#d8e3df',
    backgroundColor: '#ffffff'
  },
  optionPillDark: {
    borderColor: '#2a3942',
    backgroundColor: '#1f2c33'
  },
  optionPillActive: {
    borderColor: '#008069',
    backgroundColor: '#008069'
  },
  optionPillText: {
    color: '#334155',
    fontSize: 12,
    fontWeight: '800'
  },
  optionPillTextActive: {
    color: '#ffffff'
  },
  infoRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8
  },
  actionRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 8
  },
  memberActions: {
    flexDirection: 'row',
    gap: 6
  },
  smallIconButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#f1f5f9'
  },
  dangerButton: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#fecaca',
    backgroundColor: '#fff1f2'
  },
  dangerButtonText: {
    color: '#b42318',
    fontWeight: '800'
  },
  settingsHint: {
    marginTop: 12,
    paddingHorizontal: 4,
    color: '#64748b',
    fontSize: 12,
    lineHeight: 18
  },
  searchBox: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    marginBottom: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    backgroundColor: '#ffffff'
  },
  searchInput: {
    flex: 1,
    minHeight: 42,
    paddingHorizontal: 0,
    borderWidth: 0,
    color: '#0f172a'
  },
  contactSaveBox: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10
  },
  contactInput: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    color: '#0f172a',
    backgroundColor: '#ffffff'
  },
  contactSaveButton: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#008069'
  },
  quickActions: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 8
  },
  actionButton: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#b9dfd7',
    backgroundColor: '#e7f6f2'
  },
  actionButtonText: {
    color: '#0f5d55',
    fontWeight: '800'
  },
  groupButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 8,
    borderRadius: 8,
    backgroundColor: '#e7f5f1'
  },
  groupButtonText: {
    color: '#0f5d55',
    fontWeight: '700'
  },
  groupPanel: {
    gap: 8,
    marginBottom: 12,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    backgroundColor: '#ffffff'
  },
  memberRow: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: '#f8fafc'
  },
  memberRowSelected: {
    backgroundColor: '#e7f6f2'
  },
  memberRowSelectedDark: {
    backgroundColor: '#173d39'
  },
  checkBox: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#ffffff'
  },
  checkBoxSelected: {
    borderColor: '#008069',
    backgroundColor: '#008069'
  },
  memberName: {
    flex: 1,
    minWidth: 0,
    color: '#0f172a',
    fontWeight: '600'
  },
  sectionTitle: {
    marginTop: 14,
    marginBottom: 8,
    color: '#64748b',
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase'
  },
  row: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    marginBottom: 8,
    borderRadius: 8,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e2e8f0'
  },
  rowDark: {
    backgroundColor: '#111b21',
    borderColor: '#1f2c33'
  },
  rowText: {
    flex: 1,
    minWidth: 0,
    gap: 3
  },
  rowTitle: {
    color: '#0f172a',
    fontSize: 16,
    fontWeight: '800'
  },
  rowSubtitle: {
    color: '#64748b',
    fontSize: 13
  },
  rowTime: {
    minWidth: 54,
    alignSelf: 'flex-start',
    textAlign: 'right',
    color: '#64748b',
    fontSize: 11,
    fontWeight: '700'
  },
  chatPane: {
    flex: 1
  },
  chatHeader: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0'
  },
  backButton: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8
  },
  chatHeaderText: {
    flex: 1,
    minWidth: 0
  },
  chatTitle: {
    color: '#0f172a',
    fontSize: 17,
    fontWeight: '800'
  },
  chatSubtitle: {
    color: '#64748b',
    fontSize: 12
  },
  messageList: {
    flexGrow: 1,
    padding: 14,
    gap: 8,
    backgroundColor: '#f8fafc'
  },
  wallpaperMint: {
    backgroundColor: '#d9fdd3'
  },
  wallpaperPlain: {
    backgroundColor: '#f8fafc'
  },
  messageListDark: {
    backgroundColor: '#0b141a'
  },
  dateChip: {
    alignSelf: 'center',
    marginVertical: 4,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#e7f6f2'
  },
  dateChipDark: {
    backgroundColor: '#1f2c33'
  },
  dateChipText: {
    color: '#0f5d55',
    fontSize: 12,
    fontWeight: '800'
  },
  emptyText: {
    marginTop: 24,
    textAlign: 'center',
    color: '#64748b'
  },
  bubble: {
    maxWidth: '82%',
    alignSelf: 'flex-start',
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e2e8f0'
  },
  bubbleDark: {
    backgroundColor: '#111b21',
    borderColor: '#1f2c33'
  },
  bubbleOwn: {
    alignSelf: 'flex-end',
    borderColor: '#b9dfd7',
    backgroundColor: '#e7f6f2'
  },
  bubbleOwnDark: {
    borderColor: '#1d635a',
    backgroundColor: '#173d39'
  },
  messageImage: {
    width: 220,
    height: 180,
    marginBottom: 8,
    borderRadius: 8,
    backgroundColor: '#f1f5f9'
  },
  fileLink: {
    maxWidth: 240,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#e0f2fe'
  },
  fileLinkText: {
    flex: 1,
    minWidth: 0,
    color: '#0369a1',
    fontWeight: '800'
  },
  quotedMessage: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderLeftWidth: 3,
    borderLeftColor: '#0f5d55',
    borderRadius: 8,
    backgroundColor: '#f1f5f9'
  },
  quotedMessageDark: {
    backgroundColor: '#1f2c33'
  },
  quotedMessageText: {
    flex: 1,
    minWidth: 0,
    color: '#64748b',
    fontSize: 13,
    fontWeight: '700'
  },
  messageText: {
    color: '#0f172a',
    fontSize: 15
  },
  messageTextCompact: {
    fontSize: 14
  },
  messageTextLarge: {
    fontSize: 17
  },
  messageMeta: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    gap: 8,
    marginTop: 5
  },
  inlineReplyButton: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8
  },
  messageTime: {
    color: '#64748b',
    fontSize: 11
  },
  messageStatus: {
    color: '#64748b',
    fontSize: 11,
    fontWeight: '600'
  },
  attachmentBar: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0'
  },
  attachmentName: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  attachmentText: {
    flex: 1,
    minWidth: 0,
    color: '#334155',
    fontWeight: '600'
  },
  clearAttachmentButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#f1f5f9'
  },
  composerNotice: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: '#b42318',
    backgroundColor: '#fff1f2',
    borderTopWidth: 1,
    borderTopColor: '#fecaca',
    fontSize: 13,
    fontWeight: '800'
  },
  replyDraft: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    borderLeftWidth: 3,
    borderLeftColor: '#0f5d55',
    backgroundColor: '#ffffff'
  },
  replyDraftText: {
    flex: 1,
    minWidth: 0,
    color: '#334155',
    fontWeight: '700'
  },
  attachmentPreviewStrip: {
    maxHeight: 126,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0'
  },
  attachmentPreviewContent: {
    gap: 8,
    padding: 10
  },
  attachmentPreview: {
    width: 118,
    height: 104,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#dbe4f0',
    backgroundColor: '#f8fafc'
  },
  attachmentPreviewDark: {
    backgroundColor: '#1f2c33',
    borderColor: '#2a3942'
  },
  attachmentPreviewImage: {
    width: '100%',
    height: 72,
    backgroundColor: '#f1f5f9'
  },
  attachmentPreviewText: {
    width: '100%',
    paddingHorizontal: 6,
    paddingTop: 5,
    color: '#64748b',
    fontSize: 12,
    fontWeight: '700'
  },
  attachmentPreviewRemove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: '#ffffff'
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    padding: 12,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0'
  },
  toolButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#f1f5f9'
  },
  messageInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 104,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 12 : 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#dbe4f0',
    color: '#0f172a',
    backgroundColor: '#ffffff'
  },
  sendButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#008069'
  },
  selectedMembers: {
    minHeight: 44,
    maxHeight: 52
  },
  selectedMembersContent: {
    alignItems: 'center',
    gap: 8
  },
  selectedMemberChip: {
    maxWidth: 160,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: '#f1f5f9'
  },
  selectedMemberText: {
    maxWidth: 82,
    color: '#0f172a',
    fontSize: 12,
    fontWeight: '800'
  },
  emptyInlineText: {
    paddingVertical: 10,
    color: '#64748b',
    fontSize: 13,
    fontWeight: '700'
  },
  groupActions: {
    flexDirection: 'row',
    gap: 8
  },
  errorText: {
    color: '#b42318',
    fontSize: 13,
    fontWeight: '800'
  },
  inputDark: {
    color: '#e9edef',
    backgroundColor: '#1f2c33',
    borderColor: '#2a3942'
  },
  textDark: {
    color: '#e9edef'
  },
  mutedTextDark: {
    color: '#94a3b8'
  }
});
