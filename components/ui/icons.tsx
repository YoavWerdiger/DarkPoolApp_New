import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

/**
 * ספריית אייקונים אחת (פריט 47): השמות של lucide-react-native, מצוירים ב-Ionicons.
 * כך כל קריאה קיימת (`<Trash2 size color strokeWidth />`, `icon={Trash2}`) עובדת בלי שינוי.
 * strokeWidth מתעלמים (גופן); fill ≠ none → הגרסה המלאה של האייקון כשיש כזו.
 * מסך חדש — עדיף `<Ionicons name=... />` ישירות.
 */
export type IconProps = {
  size?: number | string;
  color?: string;
  strokeWidth?: number | string;
  absoluteStrokeWidth?: boolean;
  fill?: string;
  style?: StyleProp<ViewStyle> | object;
  accessibilityLabel?: string;
  testID?: string;
};

export type LucideIcon = React.FC<IconProps>;

type GlyphName = React.ComponentProps<typeof Ionicons>['name'];

function icon(displayName: string, glyph: GlyphName, filledGlyph?: GlyphName): LucideIcon {
  function Icon({ size = 24, color = 'black', fill, style, accessibilityLabel, testID }: IconProps) {
    const name = filledGlyph && fill && fill !== 'none' && fill !== 'transparent' ? filledGlyph : glyph;
    const px = typeof size === 'string' ? parseFloat(size) || 24 : size;
    // תיבה ריבועית קבועה בגודל המבוקש — כמו ה-SVG של lucide. גליף של גופן תופס רוחב תו
    // וגובה שורה משלו, וזה הזיז אייקונים בשורות ההגדרות. הגליף קטן מעט: ב-lucide יש שוליים
    // פנימיים בתוך ה-viewBox, ו-Ionicons ממלא כמעט את כל הריבוע.
    return (
      <View
        style={[{ width: px, height: px, alignItems: 'center', justifyContent: 'center' }, style as StyleProp<ViewStyle>]}
        accessibilityLabel={accessibilityLabel}
        accessible={!!accessibilityLabel}
        testID={testID}
        pointerEvents="none"
      >
        <Ionicons name={name} size={Math.round(px * 0.92)} color={color} style={{ lineHeight: Math.round(px * 0.92) }} />
      </View>
    );
  }
  Icon.displayName = displayName;
  return Icon;
}

export const Activity = icon('Activity', 'pulse-outline', 'pulse');
export const AlertCircle = icon('AlertCircle', 'alert-circle-outline', 'alert-circle');
export const AlertTriangle = icon('AlertTriangle', 'warning-outline', 'warning');
export const ArrowLeft = icon('ArrowLeft', 'arrow-back-outline', 'arrow-back');
export const ArrowLeftRight = icon('ArrowLeftRight', 'swap-horizontal-outline', 'swap-horizontal');
export const ArrowRight = icon('ArrowRight', 'arrow-forward-outline', 'arrow-forward');
export const AtSign = icon('AtSign', 'at-outline', 'at');
export const Award = icon('Award', 'ribbon-outline', 'ribbon');
export const BadgeCheck = icon('BadgeCheck', 'checkmark-done-circle-outline', 'checkmark-done-circle');
export const Ban = icon('Ban', 'ban-outline', 'ban');
export const Banknote = icon('Banknote', 'cash-outline', 'cash');
export const BarChart3 = icon('BarChart3', 'bar-chart-outline', 'bar-chart');
export const Bell = icon('Bell', 'notifications-outline', 'notifications');
export const BellOff = icon('BellOff', 'notifications-off-outline', 'notifications-off');
export const BellRing = icon('BellRing', 'notifications-circle-outline', 'notifications-circle');
export const Bitcoin = icon('Bitcoin', 'logo-bitcoin');
export const BookOpen = icon('BookOpen', 'book-outline', 'book');
export const Briefcase = icon('Briefcase', 'briefcase-outline', 'briefcase');
export const Calendar = icon('Calendar', 'calendar-outline', 'calendar');
export const CalendarCheck = icon('CalendarCheck', 'calendar-number-outline', 'calendar-number');
export const CalendarX = icon('CalendarX', 'calendar-clear-outline', 'calendar-clear');
export const Camera = icon('Camera', 'camera-outline', 'camera');
export const CandlestickChart = icon('CandlestickChart', 'stats-chart-outline', 'stats-chart');
export const ChartColumnBig = icon('ChartColumnBig', 'bar-chart-outline', 'bar-chart');
export const ChartLine = icon('ChartLine', 'analytics-outline', 'analytics');
export const Check = icon('Check', 'checkmark');
export const CheckCircle2 = icon('CheckCircle2', 'checkmark-circle-outline', 'checkmark-circle');
export const ChevronDown = icon('ChevronDown', 'chevron-down');
export const ChevronLeft = icon('ChevronLeft', 'chevron-back');
export const ChevronRight = icon('ChevronRight', 'chevron-forward');
export const ChevronUp = icon('ChevronUp', 'chevron-up');
export const CircleDollarSign = icon('CircleDollarSign', 'logo-usd');
export const ClipboardList = icon('ClipboardList', 'clipboard-outline', 'clipboard');
export const Clock = icon('Clock', 'time-outline', 'time');
export const Copy = icon('Copy', 'copy-outline', 'copy');
export const CreditCard = icon('CreditCard', 'card-outline', 'card');
export const Crown = icon('Crown', 'diamond-outline', 'diamond');
export const Database = icon('Database', 'server-outline', 'server');
export const DollarSign = icon('DollarSign', 'logo-usd');
export const Download = icon('Download', 'download-outline', 'download');
export const Edit = icon('Edit', 'create-outline', 'create');
export const Edit3 = icon('Edit3', 'pencil-outline', 'pencil');
export const Eraser = icon('Eraser', 'backspace-outline', 'backspace');
export const ExternalLink = icon('ExternalLink', 'open-outline', 'open');
export const Eye = icon('Eye', 'eye-outline', 'eye');
export const EyeOff = icon('EyeOff', 'eye-off-outline', 'eye-off');
export const File = icon('File', 'document-outline', 'document');
export const FileText = icon('FileText', 'document-text-outline', 'document-text');
export const Fingerprint = icon('Fingerprint', 'finger-print-outline', 'finger-print');
export const Flag = icon('Flag', 'flag-outline', 'flag');
export const Forward = icon('Forward', 'arrow-redo-outline', 'arrow-redo');
export const Gift = icon('Gift', 'gift-outline', 'gift');
export const Globe = icon('Globe', 'globe-outline', 'globe');
export const GraduationCap = icon('GraduationCap', 'school-outline', 'school');
export const HardDrive = icon('HardDrive', 'save-outline', 'save');
export const Hash = icon('Hash', 'pricetag-outline', 'pricetag');
export const Heart = icon('Heart', 'heart-outline', 'heart');
export const Home = icon('Home', 'home-outline', 'home');
export const Image = icon('Image', 'image-outline', 'image');
export const ImageIcon = icon('ImageIcon', 'image-outline', 'image');
export const Images = icon('Images', 'images-outline', 'images');
export const Inbox = icon('Inbox', 'file-tray-outline', 'file-tray');
export const Info = icon('Info', 'information-circle-outline', 'information-circle');
export const Key = icon('Key', 'key-outline', 'key');
export const KeyRound = icon('KeyRound', 'key-outline', 'key');
export const Languages = icon('Languages', 'language-outline', 'language');
export const Layers = icon('Layers', 'layers-outline', 'layers');
export const LifeBuoy = icon('LifeBuoy', 'help-buoy-outline', 'help-buoy');
export const List = icon('List', 'list-outline', 'list');
export const Lock = icon('Lock', 'lock-closed-outline', 'lock-closed');
export const LogOut = icon('LogOut', 'log-out-outline', 'log-out');
export const Mail = icon('Mail', 'mail-outline', 'mail');
export const MessageCircle = icon('MessageCircle', 'chatbubble-outline', 'chatbubble');
export const MessageSquare = icon('MessageSquare', 'chatbox-outline', 'chatbox');
export const MessageSquareText = icon('MessageSquareText', 'chatbox-ellipses-outline', 'chatbox-ellipses');
export const MessagesSquare = icon('MessagesSquare', 'chatbubbles-outline', 'chatbubbles');
export const Mic = icon('Mic', 'mic-outline', 'mic');
export const Moon = icon('Moon', 'moon-outline', 'moon');
export const MoreVertical = icon('MoreVertical', 'ellipsis-vertical');
export const Music = icon('Music', 'musical-notes-outline', 'musical-notes');
export const Newspaper = icon('Newspaper', 'newspaper-outline', 'newspaper');
export const Palette = icon('Palette', 'color-palette-outline', 'color-palette');
export const Pause = icon('Pause', 'pause');
export const Pencil = icon('Pencil', 'pencil-outline', 'pencil');
export const Phone = icon('Phone', 'call-outline', 'call');
export const PieChart = icon('PieChart', 'pie-chart-outline', 'pie-chart');
export const Pin = icon('Pin', 'pin-outline', 'pin');
export const PinOff = icon('PinOff', 'remove-circle-outline', 'remove-circle');
export const Play = icon('Play', 'play-outline', 'play');
export const PlayCircle = icon('PlayCircle', 'play-circle-outline', 'play-circle');
export const Plus = icon('Plus', 'add');
export const PlusCircle = icon('PlusCircle', 'add-circle-outline', 'add-circle');
export const Receipt = icon('Receipt', 'receipt-outline', 'receipt');
export const RefreshCcw = icon('RefreshCcw', 'refresh-outline', 'refresh');
export const RefreshCw = icon('RefreshCw', 'refresh-outline', 'refresh');
export const Reply = icon('Reply', 'arrow-undo-outline', 'arrow-undo');
export const Rocket = icon('Rocket', 'rocket-outline', 'rocket');
export const RotateCcw = icon('RotateCcw', 'reload-outline', 'reload');
export const Save = icon('Save', 'save-outline', 'save');
export const Scale = icon('Scale', 'scale-outline', 'scale');
export const ScanFace = icon('ScanFace', 'scan-outline', 'scan');
export const Scissors = icon('Scissors', 'cut-outline', 'cut');
export const ScrollText = icon('ScrollText', 'reader-outline', 'reader');
export const Search = icon('Search', 'search-outline', 'search');
export const Send = icon('Send', 'send-outline', 'send');
export const Settings = icon('Settings', 'settings-outline', 'settings');
export const Share = icon('Share', 'share-outline', 'share');
export const Share2 = icon('Share2', 'share-social-outline', 'share-social');
export const Shield = icon('Shield', 'shield-outline', 'shield');
export const ShieldCheck = icon('ShieldCheck', 'shield-checkmark-outline', 'shield-checkmark');
export const SlidersHorizontal = icon('SlidersHorizontal', 'options-outline', 'options');
export const Smartphone = icon('Smartphone', 'phone-portrait-outline', 'phone-portrait');
export const Sparkles = icon('Sparkles', 'sparkles-outline', 'sparkles');
export const Square = icon('Square', 'square-outline', 'square');
export const Star = icon('Star', 'star-outline', 'star');
export const Sun = icon('Sun', 'sunny-outline', 'sunny');
export const Trash2 = icon('Trash2', 'trash-outline', 'trash');
export const TrendingDown = icon('TrendingDown', 'trending-down-outline', 'trending-down');
export const TrendingUp = icon('TrendingUp', 'trending-up-outline', 'trending-up');
export const Trophy = icon('Trophy', 'trophy-outline', 'trophy');
export const Type = icon('Type', 'text-outline', 'text');
export const User = icon('User', 'person-outline', 'person');
export const UserMinus = icon('UserMinus', 'person-remove-outline', 'person-remove');
export const UserPen = icon('UserPen', 'person-circle-outline', 'person-circle');
export const UserRound = icon('UserRound', 'person-circle-outline', 'person-circle');
export const Users = icon('Users', 'people-outline', 'people');
export const Video = icon('Video', 'videocam-outline', 'videocam');
export const Volume2 = icon('Volume2', 'volume-high-outline', 'volume-high');
export const VolumeX = icon('VolumeX', 'volume-mute-outline', 'volume-mute');
export const Wallet = icon('Wallet', 'wallet-outline', 'wallet');
export const Wifi = icon('Wifi', 'wifi-outline', 'wifi');
export const X = icon('X', 'close');
export const XCircle = icon('XCircle', 'close-circle-outline', 'close-circle');
export const Zap = icon('Zap', 'flash-outline', 'flash');
