import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TURNS, Turn, describeFrame } from '../grid/view';
import { LibraryEntry, LibraryService } from '../data/library';
import { PresetStore } from '../data/presets';
import {
  EXPORT_EXTENSION,
  Session,
  addScene,
  duplicateSession,
  findMap,
  gridStatus,
  mapRef,
  moveScene,
  newId,
  readExport,
  removeScene,
  titleFromName,
  toggleId,
  updateScene,
} from '../data/session';
import { SessionStore, downloadBundle } from '../data/session-store';
import { DataStore, IMAGE_ACCEPT } from '../data/store';
import { ThemeService } from '../data/theme';
import { Icon } from '../shared/icon';
import { KeyPrompt } from '../shared/key-prompt';

/**
 * Preparing sessions before game night.
 *
 * A session is a running order of scenes (each a map from the library with its own turn and
 * framing), plus its cast, handouts, notes and hold-screen line. Nothing here touches the
 * TV. "Resume" opens the table with the session's scene prepared and the TV on hold.
 */
@Component({
  selector: 'app-sessions-screen',
  imports: [Icon, KeyPrompt, RouterLink],
  templateUrl: './sessions-screen.html',
  styleUrl: './sessions-screen.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionsScreen {
  readonly sessions = inject(SessionStore);
  readonly store = inject(DataStore);
  readonly presets = inject(PresetStore);
  readonly library = inject(LibraryService);
  readonly theme = inject(ThemeService);
  private readonly router = inject(Router);

  readonly turns = TURNS;
  readonly accept = IMAGE_ACCEPT;
  readonly describeFrame = describeFrame;

  readonly query = signal('');
  readonly chosenId = signal<string | null>(this.sessions.activeId());
  readonly finding = signal(false);
  readonly findQuery = signal('');
  readonly message = signal<string | null>(null);
  readonly keyDismissed = signal(false);

  readonly selected = computed(() => {
    const all = this.sessions.sorted();
    return all.find((s) => s.id === this.chosenId()) ?? all.find((s) => !s.archived) ?? null;
  });

  private readonly matching = computed(() => {
    const q = this.query().trim().toLowerCase();
    const all = this.sessions.sorted();
    if (!q) return all;
    return all.filter(
      (s) => s.name.toLowerCase().includes(q) || s.scenes.some((x) => x.title.toLowerCase().includes(q) || x.map.name.toLowerCase().includes(q)),
    );
  });
  readonly current = computed(() => this.matching().filter((s) => !s.archived));
  readonly archived = computed(() => this.matching().filter((s) => s.archived));

  readonly castById = computed(() => new Map(this.sessions.cast().map((c) => [c.id, c])));
  readonly handoutById = computed(() => new Map(this.sessions.handouts().map((h) => [h.id, h])));

  readonly found = computed(() => {
    const q = this.findQuery().trim().toLowerCase();
    const entries = this.library.entries();
    return (q ? entries.filter((e) => e.meta.path.toLowerCase().includes(q)) : entries).slice(0, 8);
  });

  readonly resumeIndex = computed(() => {
    const s = this.selected();
    if (!s || !s.scenes.length) return null;
    return Math.max(0, s.scenes.findIndex((x) => x.id === s.resume.sceneId));
  });

  readonly attention = computed(() => {
    const s = this.selected();
    if (!s) return 0;
    return s.scenes.filter((x) => this.missing(x.map) || gridStatus(x.map, this.presets.keys()).tone !== 'ok').length;
  });

  readonly savedLine = computed(() => {
    if (this.store.error()) return this.store.error()!;
    const where = this.store.mode() === 'server' ? 'Saved on the Umbrel' : 'Saved in this browser';
    const at = this.store.lastSaved();
    return at ? `${where}, ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : where;
  });

  constructor() {
    // Opened directly (a bookmark, a reload), the page still carries index.html's dark default.
    this.theme.start();
    void this.library.ensure();
  }

  // ---- the list ----

  newSession(): void {
    const s = this.sessions.create('New session', new Date().toISOString().slice(0, 10));
    this.chosenId.set(s.id);
  }

  choose(session: Session): void {
    this.chosenId.set(session.id);
    this.finding.set(false);
  }

  summary(s: Session): string {
    const parts = [
      s.date ? formatDate(s.date) : 'No date',
      `${s.scenes.length} ${s.scenes.length === 1 ? 'scene' : 'scenes'}`,
    ];
    if (s.handouts.length) parts.push(`${s.handouts.length} handouts`);
    if (s.cast.length) parts.push(`${s.cast.length} cast`);
    return parts.join(' · ');
  }

  resumeLine(s: Session): string | null {
    const i = s.scenes.findIndex((x) => x.id === s.resume.sceneId);
    return i >= 0 ? `Resume at scene ${i + 1}` : null;
  }

  // ---- the selected session ----

  edit(change: (s: Session) => Session): void {
    const s = this.selected();
    if (s) this.sessions.update(s.id, change);
  }

  rename(name: string): void {
    this.edit((s) => ({ ...s, name: name.slice(0, 120) || 'Untitled session' }));
  }

  setDate(date: string): void {
    this.edit((s) => ({ ...s, date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '' }));
  }

  duplicate(): void {
    const s = this.selected();
    if (!s) return;
    const copy = duplicateSession(s, new Date());
    this.sessions.add(copy);
    this.chosenId.set(copy.id);
  }

  toggleArchived(): void {
    this.edit((s) => ({ ...s, archived: !s.archived }));
  }

  resume(): void {
    const s = this.selected();
    if (!s) return;
    this.sessions.flushSessions();
    this.sessions.pendingResume.set(s.id);
    void this.router.navigateByUrl('/control');
  }

  // ---- the running order ----

  addFromLibrary(entry: LibraryEntry): void {
    this.edit((s) =>
      addScene(s, { id: newId(), title: titleFromName(entry.meta.name), map: mapRef(entry.meta), turn: null, frame: { mode: 'whole' }, notes: '' }),
    );
  }

  move(index: number, by: number): void {
    this.edit((s) => moveScene(s, index, index + by));
  }

  /** Alt+↑ / Alt+↓ moves the focused row: the keyboard path beside the arrow buttons. */
  rowKey(event: KeyboardEvent, index: number): void {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    event.preventDefault();
    const by = event.key === 'ArrowUp' ? -1 : 1;
    this.move(index, by);
    const row = (event.currentTarget as HTMLElement).parentElement?.children[index + by] as HTMLElement | undefined;
    queueMicrotask(() => row?.focus());
  }

  retitle(sceneId: string, title: string): void {
    this.edit((s) => updateScene(s, sceneId, { title: title.slice(0, 120) }));
  }

  setSceneTurn(sceneId: string, value: string): void {
    const turn = value === '' ? null : (Number(value) as Turn);
    this.edit((s) => updateScene(s, sceneId, { turn }));
  }

  remove(sceneId: string): void {
    this.edit((s) => removeScene(s, sceneId));
  }

  missing(ref: { key: string; path: string; stored?: string }): boolean {
    if (ref.stored) return false;
    const entries = this.library.entries();
    return entries.length > 0 && !findMap({ ...ref, name: '', size: 0, kind: 'image' }, entries);
  }

  grid(ref: { key: string; name: string }) {
    return gridStatus(ref, this.presets.keys());
  }

  // ---- cast, handouts, notes ----

  toggleCast(id: string, on: boolean): void {
    this.edit((s) => ({ ...s, cast: toggleId(s.cast, id, on) }));
  }

  toggleHandout(id: string, on: boolean): void {
    this.edit((s) => ({ ...s, handouts: toggleId(s.handouts, id, on) }));
  }

  async uploadHandout(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const s = this.selected();
    if (file) await this.sessions.addHandout(file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' '), file, s?.id);
  }

  async addCast(event: Event): Promise<void> {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    const file = data.get('image');
    if (!(file instanceof File) || file.size === 0) return;
    await this.sessions.addCastMember(String(data.get('name') ?? ''), String(data.get('line') ?? ''), file, this.selected()?.id);
    form.reset();
  }

  withNotes(notes: string) {
    return (s: Session): Session => ({ ...s, notes: notes.slice(0, 20_000) });
  }

  withHoldLine(holdLine: string) {
    return (s: Session): Session => ({ ...s, holdLine: holdLine.slice(0, 140) });
  }

    // ---- export and import ----

  async exportAll(): Promise<void> {
    const bundle = await this.sessions.exportBundle();
    downloadBundle(bundle, `chaos-maps-${new Date().toISOString().slice(0, 10)}${EXPORT_EXTENSION}`);
    this.message.set(`Exported ${bundle.sessions.length} sessions, ${Object.keys(bundle.media).length} images and ${Object.keys(bundle.presets).length} grids.`);
  }

  async exportOne(): Promise<void> {
    const s = this.selected();
    if (!s) return;
    const bundle = await this.sessions.exportBundle([s.id]);
    const slug = s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'session';
    downloadBundle(bundle, `${slug}${EXPORT_EXTENSION}`);
  }

  async importFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      this.message.set('That file is not a Chaos Maps export.');
      return;
    }
    const bundle = readExport(parsed);
    if (!bundle) {
      this.message.set('That file is not a Chaos Maps export.');
      return;
    }
    const result = await this.sessions.importBundle(bundle);
    this.message.set(`Restored ${result.sessions} sessions, ${result.images} images and ${result.grids} grids.`);
  }

  async bringGrids(): Promise<void> {
    const n = await this.sessions.bringBrowserGrids();
    this.message.set(n ? `Copied ${n} grids from this browser to the Umbrel.` : 'This browser has no grids the Umbrel lacks.');
  }

  async unlocked(): Promise<void> {
    await this.sessions.load();
  }

  formatDate = formatDate;

  when(iso: string | null): string {
    if (!iso) return 'never';
    const d = new Date(iso);
    return d.toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  }
}

function formatDate(date: string): string {
  const d = new Date(`${date}T12:00:00`);
  return Number.isNaN(d.getTime()) ? date : d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
