import { createContext, useContext, useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { get, set } from 'idb-keyval';
import { initializeFfmpeg } from '../utils/ffmpegConfig';
import { saveToHistory } from '../utils/historyStorage';

const ProcessingContext = createContext();

function safeRevokeObjectUrl(url) {
  if (typeof url === 'string' && url.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
}

export function ProcessingProvider({ children }) {
  // Array of { id, title, type, progress, log, status: 'running'|'success'|'error', resultUrl, resultBlob, error, downloadName }
  const [jobs, setJobs] = useState([]);
  const jobsRef = useRef(jobs);

  const [workspaces, setWorkspaces] = useState({});
  const workspacesRef = useRef(workspaces);
  const [isWorkspacesLoaded, setIsWorkspacesLoaded] = useState(false);

  const addJob = useCallback((job) => {
    const newJob = { ...job, progress: 0, status: 'running', log: 'Starting...', startedAt: Date.now() };
    const next = [...jobsRef.current, newJob];
    jobsRef.current = next;
    setJobs(next);
  }, []);

  const updateJob = useCallback((id, updates) => {
    const prevJobs = jobsRef.current;
    const existingJob = prevJobs.find(j => j.id === id);

    // If the job was already dismissed before an async worker finished, revoke any orphaned resultUrl
    if (!existingJob) {
      if (updates?.resultUrl) {
        safeRevokeObjectUrl(updates.resultUrl);
      }
      return;
    }

    // Revoke old resultUrl outside the state updater if replaced or cleared
    if ('resultUrl' in updates && existingJob.resultUrl && updates.resultUrl !== existingJob.resultUrl) {
      safeRevokeObjectUrl(existingJob.resultUrl);
    }

    const merged = { ...existingJob, ...updates };
    const next = prevJobs.map(job => (job.id === id ? merged : job));
    jobsRef.current = next;
    setJobs(next);

    // Side-effect history persistence outside the state updater (StrictMode-safe)
    if (updates.status === 'success') {
      const fname = merged.downloadName || 'processed-output';
      const jobUniqueKey = `${id}-${Date.now()}`;
      if (merged.resultBlob instanceof Blob) {
        saveToHistory(merged.resultBlob, fname, { jobId: jobUniqueKey });
      } else if (merged.resultUrl) {
        fetch(merged.resultUrl)
          .then(r => r.blob())
          .then(b => saveToHistory(b, fname, { jobId: jobUniqueKey }))
          .catch(() => {});
      }
    }
  }, []);

  const createFfmpegInstance = useCallback(async () => {
    try {
      return await initializeFfmpeg();
    } catch (err) {
      console.error("FFmpeg failed to spawn:", err);
      throw err;
    }
  }, []);

  const removeJob = useCallback((id) => {
    const prevJobs = jobsRef.current;
    const job = prevJobs.find(j => j.id === id);
    if (!job) return;
    if (job.resultUrl) {
      safeRevokeObjectUrl(job.resultUrl);
    }
    const next = prevJobs.filter(j => j.id !== id);
    jobsRef.current = next;
    setJobs(next);
  }, []);

  useEffect(() => {
    let cancelled = false;

    get('webtools-workspaces').then(restored => {
      if (cancelled) return;

      if (restored) {
        // Migrate any legacy 'video-compressor' workspace key to 'video-compress'
        if (restored['video-compressor']) {
          restored['video-compress'] = [
            ...(restored['video-compress'] || []),
            ...restored['video-compressor']
          ];
          delete restored['video-compressor'];
        }
        // Regenerate Blob URLs for Files since they expire on page reload
        for (const toolId in restored) {
          if (!Array.isArray(restored[toolId])) continue;
          restored[toolId] = restored[toolId].map(slot => {
            const nextSlot = { ...slot };
            const file = nextSlot.imageFile || nextSlot.videoFile || nextSlot.lottieFile || nextSlot.file;
            if (file instanceof Blob) {
              nextSlot.previewUrl = URL.createObjectURL(file);
            }
            // Reset any running probe state since background processes can't be restored
            if (nextSlot.isProbing) nextSlot.isProbing = false;
            return nextSlot;
          });
        }
        const prev = workspacesRef.current;
        const merged = { ...restored };
        for (const key in prev) {
          if (prev[key]?.length) {
            const existingIds = new Set((merged[key] || []).map(s => s.id));
            merged[key] = [...(merged[key] || []), ...prev[key].filter(s => !existingIds.has(s.id))];
          }
        }
        workspacesRef.current = merged;
        setWorkspaces(merged);
      }
      setIsWorkspacesLoaded(true);
    }).catch(err => {
      if (cancelled) return;
      console.error("Failed to restore workspaces from IndexedDB:", err);
      setIsWorkspacesLoaded(true);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // Debounce IndexedDB persistence so rapid slider/cropper updates don't re-serialize large Blobs per pixel
  useEffect(() => {
    if (!isWorkspacesLoaded) return;
    const timer = setTimeout(() => {
      set('webtools-workspaces', workspaces).catch(err => {
        console.error("Failed to save workspaces to IndexedDB:", err);
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [workspaces, isWorkspacesLoaded]);

  const addSlot = useCallback((toolId, slotData) => {
    const prev = workspacesRef.current;
    const next = {
      ...prev,
      [toolId]: [...(prev[toolId] || []), slotData]
    };
    workspacesRef.current = next;
    setWorkspaces(next);
  }, []);

  const updateSlot = useCallback((toolId, slotId, updates) => {
    const prev = workspacesRef.current;
    const toolSlots = prev[toolId] || [];
    const existingSlot = toolSlots.find(s => s.id === slotId);

    // If the slot was removed while an async probe/worker ran, revoke any orphaned URLs in updates
    if (!existingSlot) {
      for (const urlKey of ['previewUrl', 'resultUrl', 'aviPreviewUrl']) {
        if (updates?.[urlKey]) {
          safeRevokeObjectUrl(updates[urlKey]);
        }
      }
      return;
    }

    for (const urlKey of ['previewUrl', 'resultUrl', 'aviPreviewUrl']) {
      if (urlKey in updates && existingSlot[urlKey] && updates[urlKey] !== existingSlot[urlKey]) {
        safeRevokeObjectUrl(existingSlot[urlKey]);
      }
    }

    const next = {
      ...prev,
      [toolId]: toolSlots.map(slot => (slot.id === slotId ? { ...slot, ...updates } : slot))
    };
    workspacesRef.current = next;
    setWorkspaces(next);
  }, []);

  const removeSlot = useCallback((toolId, slotId) => {
    const prev = workspacesRef.current;
    const toolSlots = prev[toolId] || [];
    const slot = toolSlots.find(s => s.id === slotId);
    if (slot) {
      for (const urlKey of ['previewUrl', 'resultUrl', 'aviPreviewUrl']) {
        if (slot[urlKey]) {
          safeRevokeObjectUrl(slot[urlKey]);
        }
      }
    }
    const next = {
      ...prev,
      [toolId]: toolSlots.filter(s => s.id !== slotId)
    };
    workspacesRef.current = next;
    setWorkspaces(next);
    removeJob(slotId);
  }, [removeJob]);

  const contextValue = useMemo(() => ({
    jobs,
    addJob,
    updateJob,
    removeJob,
    ffmpeg: null,
    isFfmpegLoaded: true,
    createFfmpegInstance,
    workspaces,
    addSlot,
    updateSlot,
    removeSlot
  }), [jobs, addJob, updateJob, removeJob, createFfmpegInstance, workspaces, addSlot, updateSlot, removeSlot]);

  return (
    <ProcessingContext.Provider value={contextValue}>
      {children}
    </ProcessingContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useProcessing() {
  const ctx = useContext(ProcessingContext);
  if (!ctx) {
    throw new Error('useProcessing must be used within a ProcessingProvider');
  }
  return ctx;
}
