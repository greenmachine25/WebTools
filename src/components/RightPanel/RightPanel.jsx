import { useState, useEffect } from 'react';
import { ChevronRightIcon, WrenchScrewdriverIcon } from '@heroicons/react/24/solid';
import Calculator from './Calculator';
import AspectRatioCalc from './AspectRatioCalc';
import ImageStash from './ImageStash';
import Alarms from './Alarms';
import { safeGetStorage, safeSetStorage } from '../../utils/storage';
import './RightPanel.css';

export default function RightPanel() {
  const [isOpen, setIsOpen] = useState(false);
  const [scratchpad, setScratchpad] = useState(() => {
    return safeGetStorage('webtools-scratchpad', '');
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      safeSetStorage('webtools-scratchpad', scratchpad);
    }, 250);
    return () => clearTimeout(timer);
  }, [scratchpad]);

  const handleScratchpadChange = (e) => {
    setScratchpad(e.target.value);
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      const active = document.activeElement;
      if (
        active &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName) ||
          active.isContentEditable ||
          active.closest?.('[contenteditable="true"]'))
      ) {
        return;
      }
      if (e.key.toLowerCase() === 't' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        setIsOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <>
      <div className={`right-panel ${isOpen ? 'open' : 'closed'}`}>
        <button 
          type="button"
          className="right-panel-toggle"
          onClick={() => setIsOpen(prev => !prev)}
          onDragEnter={() => setIsOpen(true)}
          title="Toggle Quick Tools"
          aria-label={isOpen ? 'Close Quick Tools panel' : 'Open Quick Tools panel'}
          aria-expanded={isOpen}
        >
          {isOpen ? <ChevronRightIcon width={24} strokeWidth={2} /> : (
            <div style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: '0.25rem' }}>
              <WrenchScrewdriverIcon width={20} />
              <div style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)', fontWeight: 'normal', letterSpacing: '1px', fontSize: '0.85rem' }}>Tools (t)</div>
            </div>
          )}
        </button>

        <div className="right-panel-content glass-panel" style={{ borderRadius: 'var(--border-radius) 0 0 var(--border-radius)', borderRight: 'none', height: '100%', overflowY: 'auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.5rem', color: 'var(--text-primary)' }}>
            <WrenchScrewdriverIcon width={24} style={{ color: 'var(--accent-color)' }} />
            <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Quick Tools</h2>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {/* 1. Calculator */}
            <div className="hide-on-drag"><Calculator /></div>

            {/* 2. Aspect Ratio Calc */}
            <div className="hide-on-drag"><AspectRatioCalc /></div>

            {/* 3. Alarms/Timers */}
            <div className="hide-on-drag"><Alarms /></div>

            {/* 4. Image Stash */}
            <div><ImageStash /></div>

            {/* 5. Scratchpad */}
            <div className="hide-on-drag" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <h4 style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Scratchpad</h4>
              <textarea 
                value={scratchpad}
                onChange={handleScratchpadChange}
                placeholder="Type quick notes here..."
                style={{ 
                  width: '100%', 
                  minHeight: '120px', 
                  background: 'var(--bg-primary)', 
                  border: '1px solid var(--border-color)', 
                  borderRadius: 'var(--border-radius-sm)', 
                  padding: '0.75rem',
                  color: 'var(--text-primary)',
                  resize: 'vertical'
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
