export type ChannelCategory =
  | 'all'
  | 'anime'
  | 'news'
  | 'drama'
  | 'variety'
  | 'sports'
  | 'movie'
  | 'other';

export interface PlaybackLinks {
  hls?: string;
  hlsPreview?: string;
  dash?: string;
  dashIPTV?: string;
  yospaceHlsFPS?: string;
  yospaceHlsPlayReady?: string;
  yospaceDash?: string;
}

export interface AbemaChannel {
  id: string;
  name: string;
  category: Exclude<ChannelCategory, 'all'>;
  broadcastRegionPolicy: number; // 0 = worldwide/unrestricted, 1 = Japan-only
  playback: PlaybackLinks;
  isLive?: boolean;
  abemaUrl: string;
}

export interface AbemaSlot {
  id: string;
  title: string;
  channelId: string;
  channelName: string;
  category: Exclude<ChannelCategory, 'all'>;
  startAt: number;
  endAt: number;
  timeshiftEndAt?: number;
  timeshiftFreeEndAt?: number;
  highlight?: string;
  content?: string;
  thumbnailUrl?: string;
  casts: string[];
  crews: string[];
  copyrights: string[];
  viewCount: number;
  commentCount: number;
  hashtag?: string;
  shareUrl?: string;
  programId?: string;
  seriesId?: string;
  seasonId?: string;
  chasePlay: boolean;
  regionPolicyLinear: number;
  regionPolicyTimeshift: number;
  abemaUrl: string;
  playback: PlaybackLinks;
}

export interface CatalogResponse {
  updatedAt: string;
  interval: number;
  channels: AbemaChannel[];
  slots: AbemaSlot[];
  hasVodToken: boolean;
}

export type ParsedAbemaInputKind =
  | 'channel'
  | 'slot'
  | 'episode'
  | 'series'
  | 'm3u8'
  | 'unknown';

export interface ParsedAbemaInput {
  kind: ParsedAbemaInputKind;
  raw: string;
  channelId?: string;
  slotId?: string;
  programId?: string;
  seriesId?: string;
  url?: string;
}

export interface HlsVariant {
  url: string;
  bandwidth: number;
  averageBandwidth?: number;
  resolution?: string;
  width?: number;
  height?: number;
  frameRate?: number;
  codecs?: string;
  audioGroup?: string;
  subtitlesGroup?: string;
  name?: string;
}

export interface HlsAudioTrack {
  groupId: string;
  name: string;
  language?: string;
  isDefault: boolean;
  autoSelect: boolean;
  uri?: string;
}

export interface HlsEncryptionKey {
  method: string;
  uri?: string;
  keyFormat?: string;
  iv?: string;
}

export interface HlsSegmentInfo {
  uri: string;
  duration: number;
  title?: string;
}

export interface HlsAnalysisResult {
  type: 'master' | 'media' | 'invalid';
  baseUrl?: string;
  version?: number;
  targetDuration?: number;
  playlistType?: string;
  isEndList: boolean;
  totalDurationSec: number;
  segmentCount: number;
  variants: HlsVariant[];
  audioTracks: HlsAudioTrack[];
  keys: HlsEncryptionKey[];
  sampleSegments: HlsSegmentInfo[];
  rawLines: number;
  hasDrmOrEncryption: boolean;
}

export interface HlsProbeResponse {
  ok: boolean;
  url: string;
  httpStatus: number;
  contentType?: string;
  geoBlocked: boolean;
  message: string;
  analysis?: HlsAnalysisResult;
  rawSnippet?: string;
}

export interface ExtractedStreamItem {
  id: string;
  kind: ParsedAbemaInputKind;
  title: string;
  subtitle?: string;
  channelId?: string;
  channelName?: string;
  programId?: string;
  seriesId?: string;
  slotId?: string;
  abemaUrl: string;
  thumbnailUrl?: string;
  startAt?: number;
  endAt?: number;
  timeshiftFreeEndAt?: number;
  regionPolicy?: number;
  highlight?: string;
  content?: string;
  casts?: string[];
  crews?: string[];
  copyrights?: string[];
  viewCount?: number;
  commentCount?: number;
  playback: PlaybackLinks;
  commands: {
    ytdlp: string;
    ffmpeg: string;
    streamlink: string;
  };
  note?: string;
  requiresTokenForVod?: boolean;
  extractedAt: string;
}

export interface VodSearchItem {
  id: string;
  seriesId?: string;
  title: string;
  seriesTitle?: string;
  description?: string;
  thumbnailUrl?: string;
  isFree?: boolean;
  abemaUrl: string;
  hlsUrl?: string;
}

export interface VodSearchResponse {
  ok: boolean;
  configured: boolean;
  message?: string;
  items: VodSearchItem[];
}
