/**
 * MathSnap application entry point: wires all core, engine, stage, studio,
 * I/O, and UI modules together cleanly.
 */

import { state, currentPage } from './core/state.js';
import { undo, redo } from './core/history.js';
import { showToast } from './core/toast.js';
import { initRulers } from './stage/rulers.js';
import { initViewport, fitPageToViewport, zoomAtScreenPoint } from './stage/viewport.js';
import { initInkLayer } from './stage/inkLayer.js';
import { initOverlayLayer } from './stage/overlayLayer.js';
import { initStageController, spawnMathAt, spawnGraphAt, spawnTextAt } from './stage/stageController.js';
import { initMathStudio } from './studio/mathStudio.js';
import { initGraphStudio } from './studio/graphStudio.js';
import { initTextAndPenStudio } from './studio/textPenStudio.js';
import { initImageStudio } from './studio/imageStudio.js';
import { initStudioShell, syncStudio } from './studio/studioShell.js';
import {
  addSheetPage,
  sheetToStageCoords,
  showHomeScreen,
  returnToWorkspace,
  closeWorkspaceToHome,
} from './io/pageManager.js';
import { importFiles, insertImageFilesAt, initPdfWorker } from './io/importer.js';
import { initExportModal, openExportModal } from './io/exporter.js';
import { initMenusAndTheme, closeAllMenus } from './ui/menusAndTheme.js';
import { initShortcutsAndDnD, setTool } from './ui/shortcuts.js';

async function ensureActivePage() {
  let p = currentPage();
  if (!p) {
    await addSheetPage('blank');
    p = currentPage();
  }
  return p;
}

function bindCommandAndLaunchActions() {
  const fileInput = document.getElementById('fileInput');
  const appendInput = document.getElementById('appendInput');
  const projectInput = document.getElementById('projectInput');

  const isImageFile = (f) =>
    Boolean(
      f &&
        ((f.type && f.type.startsWith('image/')) ||
          /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(f.name || ''))
    );

  async function handleSmartFileUpload(files) {
    if (!files.length) return;
    if (state.pages.length === 0) {
      await importFiles(files, true);
      return;
    }
    // Preserve the already-open document: insert pictures as resizable overlays
    // on the active sheet and append PDFs/projects instead of wiping state.pages.
    const imgFiles = files.filter(isImageFile);
    const docFiles = files.filter((f) => !isImageFile(f));
    if (docFiles.length) {
      await importFiles(docFiles, false);
    }
    if (imgFiles.length) {
      await insertImageFilesAt(imgFiles);
    }
  }

  const handleHomeClick = () => {
    closeAllMenus();
    const emptyState = document.getElementById('emptyState');
    const isHomeVisible = emptyState && !emptyState.classList.contains('hidden');
    if (isHomeVisible && state.pages.length > 0) {
      returnToWorkspace();
    } else {
      showHomeScreen();
    }
  };
  document.getElementById('btnHome')?.addEventListener('click', handleHomeClick);
  document.getElementById('brandHomeTrigger')?.addEventListener('click', handleHomeClick);
  document.getElementById('btnHomeResume')?.addEventListener('click', () => {
    closeAllMenus();
    returnToWorkspace();
  });
  document.getElementById('btnHomeClearWorkspace')?.addEventListener('click', () => {
    closeAllMenus();
    closeWorkspaceToHome();
    showToast('WORKSPACE CLOSED · READY FOR NEW SHEET');
  });

  document.getElementById('mOpenFile')?.addEventListener('click', () => {
    closeAllMenus();
    fileInput?.click();
  });
  document.getElementById('btnLaunchImport')?.addEventListener('click', () => fileInput?.click());
  document.getElementById('mAppendFile')?.addEventListener('click', () => {
    closeAllMenus();
    appendInput?.click();
  });
  document.getElementById('btnAddCombineFiles')?.addEventListener('click', () => appendInput?.click());
  document.getElementById('btnLaunchGrid')?.addEventListener('click', () => addSheetPage('grid'));
  document.getElementById('btnLaunchLined')?.addEventListener('click', () => addSheetPage('lined'));
  document.getElementById('btnLaunchBlank')?.addEventListener('click', () => addSheetPage('blank'));

  document.getElementById('mSaveProject')?.addEventListener('click', () => {
    closeAllMenus();
    openExportModal();
  });
  document.getElementById('btnExportMenu')?.addEventListener('click', () => {
    closeAllMenus();
    openExportModal();
  });
  document.getElementById('mLoadProject')?.addEventListener('click', () => {
    closeAllMenus();
    projectInput?.click();
  });

  fileInput?.addEventListener('change', async (e) => {
    if (e.target.files?.length) {
      await handleSmartFileUpload(Array.from(e.target.files));
    }
    e.target.value = '';
  });

  appendInput?.addEventListener('change', async (e) => {
    if (e.target.files?.length) {
      await importFiles(Array.from(e.target.files), false);
    }
    e.target.value = '';
  });

  projectInput?.addEventListener('change', async (e) => {
    if (e.target.files?.length) {
      await importFiles(Array.from(e.target.files), true);
    }
    e.target.value = '';
  });

  document.getElementById('mInsEq')?.addEventListener('click', async () => {
    closeAllMenus();
    const p = await ensureActivePage();
    const st = sheetToStageCoords(state.currentPageIdx, p.width * 0.25, p.height * 0.25);
    spawnMathAt(st.x, st.y);
  });
  document.getElementById('mInsGraph2D')?.addEventListener('click', async () => {
    closeAllMenus();
    const p = await ensureActivePage();
    const st = sheetToStageCoords(state.currentPageIdx, p.width * 0.25, p.height * 0.25);
    spawnGraphAt(st.x, st.y, '2d');
  });
  document.getElementById('mInsGraph3D')?.addEventListener('click', async () => {
    closeAllMenus();
    const p = await ensureActivePage();
    const st = sheetToStageCoords(state.currentPageIdx, p.width * 0.25, p.height * 0.25);
    spawnGraphAt(st.x, st.y, '3d');
  });
  document.getElementById('mInsText')?.addEventListener('click', async () => {
    closeAllMenus();
    const p = await ensureActivePage();
    const st = sheetToStageCoords(state.currentPageIdx, p.width * 0.25, p.height * 0.25);
    spawnTextAt(st.x, st.y);
  });

  const insertImageInput = document.getElementById('insertImageInput');
  document.getElementById('mInsImage')?.addEventListener('click', () => {
    closeAllMenus();
    insertImageInput?.click();
  });
  document.getElementById('btnRailInsertImage')?.addEventListener('click', () => {
    closeAllMenus();
    insertImageInput?.click();
  });
  document.getElementById('btnTopInsertImage')?.addEventListener('click', () => {
    closeAllMenus();
    insertImageInput?.click();
  });
  insertImageInput?.addEventListener('change', (e) => {
    if (e.target.files?.length) insertImageFilesAt(Array.from(e.target.files));
    e.target.value = '';
  });

  document.querySelectorAll('[data-sheet]').forEach((b) =>
    b.addEventListener('click', () => {
      closeAllMenus();
      addSheetPage(b.dataset.sheet);
    })
  );

  document.getElementById('mFitPage')?.addEventListener('click', () => {
    closeAllMenus();
    fitPageToViewport();
  });
  document.getElementById('mResetZoom')?.addEventListener('click', () => {
    closeAllMenus();
    zoomAtScreenPoint(1.0, window.innerWidth / 2, window.innerHeight / 2);
  });

  document.querySelectorAll('.totem-tile[data-tool]').forEach((b) =>
    b.addEventListener('click', () => setTool(b.dataset.tool))
  );

  document.getElementById('btnClearPage')?.addEventListener('click', () => {
    const p = currentPage();
    if (!p || !p.elements.length) return;
    p.elements = [];
    state.selectedId = null;
    import('./core/history.js').then(({ pushHistory }) => {
      pushHistory();
      import('./core/events.js').then(({ bus, EVENTS }) => bus.emit(EVENTS.RENDER_ALL));
      syncStudio(false);
      showToast('ACTIVE SHEET CLEARED');
    });
  });

  document.getElementById('btnUndo')?.addEventListener('click', undo);
  document.getElementById('btnRedo')?.addEventListener('click', redo);
  document.getElementById('btnZoomIn')?.addEventListener('click', () =>
    zoomAtScreenPoint(state.zoom * 1.15, window.innerWidth / 2, window.innerHeight / 2)
  );
  document.getElementById('btnZoomOut')?.addEventListener('click', () =>
    zoomAtScreenPoint(state.zoom * 0.85, window.innerWidth / 2, window.innerHeight / 2)
  );
  document.getElementById('btnZoomReset')?.addEventListener('click', () =>
    zoomAtScreenPoint(1.0, window.innerWidth / 2, window.innerHeight / 2)
  );
  document.getElementById('btnFitPage')?.addEventListener('click', fitPageToViewport);
}

window.addEventListener('DOMContentLoaded', () => {
  initPdfWorker();
  if (typeof window !== 'undefined' && window.lucide) {
    window.lucide.createIcons();
  }

  initRulers();
  initViewport();
  initInkLayer();
  initOverlayLayer();
  initStageController();

  initMathStudio();
  initGraphStudio();
  initTextAndPenStudio();
  initImageStudio();
  initStudioShell();

  initMenusAndTheme();
  initExportModal();
  initShortcutsAndDnD();
  bindCommandAndLaunchActions();

  document.getElementById('btnHome')?.classList.add('open');
  syncStudio(true);
});
