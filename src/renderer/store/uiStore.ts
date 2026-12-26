import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { clamp } from '@shared/util';
import { defaultLoopRegion } from '@shared/grid';
import { DEFAULT_TIME_SIGNATURE } from '@shared/meter';
import {
  MAX_LOOP_ZOOM,
  MAX_TIMELINE_ZOOM,
  MIN_LOOP_ZOOM,
  MIN_TIMELINE_ZOOM,
} from '@shared/constants';
import type {
  Loop,
  Region,
  SnapMode,
  Source,
  TimeSignature,
  ViewMode,
} from '@shared/types';

export type SidebarTab = 'sources' | 'loops';

export interface ImportProgress {
  done: number;
  total: number;
}

export interface BusyState {
  messageKey: string;
  params?: Record<string, string | number>;
}

interface UiState {
  view: ViewMode;
  sidebarTab: SidebarTab;
  search: string;
  selectedSourceId: string | null;
  selectedLoopId: string | null;
  selectedClipId: string | null;
  selectedClipIds: string[];
  selectedTrackId: string | null;
  regions: Record<string, Region>;
  snap: SnapMode;
  /** Zoom multiplier relative to fit-to-width in Loop Lab. */
  loopZoom: number;
  /** Pixels per project beat in the arrangement timeline. */
  timelineZoom: number;
  loopPreview: boolean;
  metronome: boolean;
  missingSourceIds: string[];
  relinkDialogOpen: boolean;
  recentProjects: string[];
  tourSeen: boolean;
  importing: ImportProgress | null;
  busy: BusyState | null;

  setView: (view: ViewMode) => void;
  setSidebarTab: (tab: SidebarTab) => void;
  setSearch: (search: string) => void;
  activateSource: (source: Source, timeSignature?: TimeSignature) => void;
  activateLoop: (loop: Loop, source: Source) => void;
  setSelectedClip: (
    id: string | null,
    options?: { additive?: boolean },
  ) => void;
  setSelectedClips: (ids: string[]) => void;
  setSelectedTrack: (id: string | null) => void;
  setSelectedSourceId: (id: string | null) => void;
  setSelectedLoopId: (id: string | null) => void;
  clearLoopSelection: () => void;
  ensureRegion: (source: Source, timeSignature?: TimeSignature) => void;
  setRegion: (sourceId: string, region: Region) => void;
  setSnap: (snap: SnapMode) => void;
  setLoopZoom: (zoom: number) => void;
  setTimelineZoom: (zoom: number) => void;
  setLoopPreview: (enabled: boolean) => void;
  setMetronome: (enabled: boolean) => void;
  setMissingSourceIds: (ids: string[]) => void;
  removeMissingSourceId: (id: string) => void;
  setRelinkDialogOpen: (open: boolean) => void;
  addRecentProject: (path: string) => void;
  removeRecentProject: (path: string) => void;
  setTourSeen: (seen: boolean) => void;
  setImporting: (progress: ImportProgress | null) => void;
  setBusy: (busy: BusyState | null) => void;
  resetForProject: (
    firstSource?: Source | null,
    firstTrackId?: string | null,
    timeSignature?: TimeSignature,
  ) => void;
}

export const useUiStore = create<UiState>()(
  persist(
    (set, get) => ({
      view: 'loop',
      sidebarTab: 'sources',
      search: '',
      selectedSourceId: null,
      selectedLoopId: null,
      selectedClipId: null,
      selectedClipIds: [],
      selectedTrackId: null,
      regions: {},
      snap: 'bar',
      loopZoom: 1,
      timelineZoom: 30,
      loopPreview: true,
      metronome: false,
      missingSourceIds: [],
      relinkDialogOpen: false,
      recentProjects: [],
      tourSeen: false,
      importing: null,
      busy: null,

      setView: (view) => set({ view }),
      setSidebarTab: (sidebarTab) => set({ sidebarTab }),
      setSearch: (search) => set({ search }),

      activateSource: (source, timeSignature = DEFAULT_TIME_SIGNATURE) => {
        const current = get();
        const regions =
          current.regions[source.id] !== undefined
            ? current.regions
            : {
                ...current.regions,
                [source.id]: defaultLoopRegion(source, timeSignature),
              };
        set({
          view: 'loop',
          selectedSourceId: source.id,
          selectedLoopId: null,
          regions,
          loopZoom: 1,
        });
      },

      activateLoop: (loop, source) => {
        set((state) => ({
          view: 'loop',
          selectedSourceId: loop.sourceId,
          selectedLoopId: loop.id,
          loopZoom: 1,
          regions: {
            ...state.regions,
            [source.id]: { start: loop.start, end: loop.end },
          },
        }));
      },

      setSelectedClip: (id, options) =>
        set((state) => {
          if (id === null) {
            return { selectedClipId: null, selectedClipIds: [] };
          }
          if (options?.additive) {
            const selectedClipIds = state.selectedClipIds.includes(id)
              ? state.selectedClipIds.filter((item) => item !== id)
              : [...state.selectedClipIds, id];
            const selectedClipId = selectedClipIds.includes(state.selectedClipId ?? '')
              ? state.selectedClipId
              : selectedClipIds[selectedClipIds.length - 1] ?? null;
            return { selectedClipIds, selectedClipId };
          }
          return { selectedClipId: id, selectedClipIds: [id] };
        }),
      setSelectedClips: (selectedClipIds) =>
        set({
          selectedClipIds,
          selectedClipId:
            selectedClipIds[selectedClipIds.length - 1] ?? null,
        }),
      setSelectedTrack: (selectedTrackId) => set({ selectedTrackId }),
      setSelectedSourceId: (selectedSourceId) => set({ selectedSourceId }),
      setSelectedLoopId: (selectedLoopId) => set({ selectedLoopId }),
      clearLoopSelection: () => set({ selectedLoopId: null }),
      ensureRegion: (source, timeSignature = DEFAULT_TIME_SIGNATURE) =>
        set((state) =>
          state.regions[source.id] !== undefined
            ? state
            : {
                regions: {
                  ...state.regions,
                  [source.id]: defaultLoopRegion(source, timeSignature),
                },
              },
        ),
      setRegion: (sourceId, region) =>
        set((state) => ({
          regions: {
            ...state.regions,
            [sourceId]: {
              start: Math.max(0, region.start),
              end: Math.max(region.start, region.end),
            },
          },
        })),
      setSnap: (snap) => set({ snap }),
      setLoopZoom: (zoom) => set({ loopZoom: clamp(zoom, MIN_LOOP_ZOOM, MAX_LOOP_ZOOM) }),
      setTimelineZoom: (zoom) =>
        set({ timelineZoom: clamp(zoom, MIN_TIMELINE_ZOOM, MAX_TIMELINE_ZOOM) }),
      setLoopPreview: (loopPreview) => set({ loopPreview }),
      setMetronome: (metronome) => set({ metronome }),
      setMissingSourceIds: (missingSourceIds) => set({ missingSourceIds }),
      removeMissingSourceId: (id) =>
        set((state) => {
          const missingSourceIds = state.missingSourceIds.filter(
            (item) => item !== id,
          );
          return {
            missingSourceIds,
            relinkDialogOpen:
              missingSourceIds.length === 0 ? false : state.relinkDialogOpen,
          };
        }),
      setRelinkDialogOpen: (relinkDialogOpen) => set({ relinkDialogOpen }),
      addRecentProject: (path) =>
        set((state) => {
          if (!path) return state;
          return {
            recentProjects: [
              path,
              ...state.recentProjects.filter((item) => item !== path),
            ].slice(0, 8),
          };
        }),
      removeRecentProject: (path) =>
        set((state) => ({
          recentProjects: state.recentProjects.filter((item) => item !== path),
        })),
      setTourSeen: (tourSeen) => set({ tourSeen }),
      setImporting: (importing) => set({ importing }),
      setBusy: (busy) => set({ busy }),
      resetForProject: (firstSource = null, firstTrackId = null) =>
        set({
          view: 'loop',
          sidebarTab: 'sources',
          search: '',
          selectedSourceId: firstSource?.id ?? null,
          selectedLoopId: null,
          selectedClipId: null,
          selectedClipIds: [],
          selectedTrackId: firstTrackId,
          regions: firstSource ? { [firstSource.id]: defaultLoopRegion(firstSource) } : {},
          missingSourceIds: [],
          relinkDialogOpen: false,
          importing: null,
          busy: null,
          loopZoom: 1,
        }),
    }),
    {
      name: 'loopi-ui-preferences',
      version: 1,
      partialize: (state) => ({
        snap: state.snap,
        loopZoom: state.loopZoom,
        timelineZoom: state.timelineZoom,
        loopPreview: state.loopPreview,
        metronome: state.metronome,
        recentProjects: state.recentProjects,
        tourSeen: state.tourSeen,
      }),
    },
  ),
);
