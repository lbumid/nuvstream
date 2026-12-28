import { DownloadValidationError } from '../types.ts';
import { type FetchText, FileList, type StreamPlan, pickRendition } from './plan.ts';
import { type XmlNode, childOf, childrenOf, parseXml, writeXml } from './xml.ts';

const unsupported = (message: string) => new DownloadValidationError('STREAM_UNSUPPORTED', message);

export function parseIsoDuration(value: string | undefined): number | null {
  const m = value?.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?)?$/);
  if (!m) return null;
  return Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0);
}

type Segment = { number: number; time: number };

/** Lists the segments of a template from its timeline, or from a fixed segment duration. */
function listSegments(attrs: Record<string, string>, timeline: XmlNode | undefined, seconds: number | null) {
  const timescale = Number(attrs.timescale) || 1;
  const offset = Number(attrs.presentationTimeOffset) || 0;
  const start = Number(attrs.startNumber ?? 1);
  const last = attrs.endNumber === undefined ? Infinity : Number(attrs.endNumber);
  const out: Segment[] = [];

  if (timeline) {
    const entries = childrenOf(timeline, 'S');
    let time = 0;
    entries.forEach((s, i) => {
      if (s.attrs.t !== undefined) time = Number(s.attrs.t);
      const d = Number(s.attrs.d);
      if (!(d > 0)) throw unsupported('The DASH manifest has an invalid segment timeline.');
      let repeat = Number(s.attrs.r ?? 0);
      if (repeat < 0) {
        const next = entries[i + 1]?.attrs.t;
        const end = next !== undefined ? Number(next) : seconds === null ? null : offset + seconds * timescale;
        if (end === null) throw unsupported('The DASH manifest does not say how long the video is.');
        repeat = Math.ceil((end - time) / d - 0.001) - 1;
      }
      for (let n = 0; n <= repeat; n++, time += d) out.push({ number: start + out.length, time });
    });
  } else {
    const duration = Number(attrs.duration);
    if (!(duration > 0)) return [{ number: start, time: 0 }];
    if (seconds === null && last === Infinity) {
      throw unsupported('The DASH manifest does not say how long the video is.');
    }
    const count = seconds === null ? last - start + 1 : Math.ceil((seconds * timescale) / duration - 0.001);
    for (let n = 0; n < count; n++) out.push({ number: start + n, time: n * duration });
  }
  return out.filter((s) => s.number <= last);
}

function fillTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\$(\w*)(?:%0(\d+)d)?\$/g, (_, name: string, width?: string) => {
    if (!name) return '$';
    if (values[name] === undefined) throw unsupported(`Unsupported DASH template: $${name}$`);
    return String(values[name]).padStart(Number(width ?? 0), '0');
  });
}

function kindOf(set: XmlNode, rep: XmlNode): string {
  const mime = rep.attrs.mimeType ?? set.attrs.mimeType ?? '';
  const type = set.attrs.contentType ?? mime.split('/')[0];
  return type === 'application' ? 'text' : type || (rep.attrs.height || set.attrs.height ? 'video' : '');
}

const isTrickMode = (set: XmlNode) =>
  childrenOf(set, 'EssentialProperty').some((p) => p.attrs.schemeIdUri?.includes('trickmode'));

const isProtected = (node: XmlNode) => childrenOf(node, 'ContentProtection').length > 0;

/** Points one representation at local files, and records those files for download. */
function localize(levels: XmlNode[], prefix: string, baseUrl: string, seconds: number | null, files: FileList) {
  const rep = levels[levels.length - 1]!;
  const inherited = (name: string) => levels.map((l) => childOf(l, name)).filter((n) => n !== undefined);
  const deepest = (nodes: XmlNode[], name: string) =>
    nodes.map((n) => childOf(n, name)).filter((n) => n !== undefined).pop();
  const resolve = (path: string) => new URL(path, baseUrl).href;
  const localInit = (path: string) => files.add(resolve(path), () => `${prefix}_init.mp4`);

  const templates = inherited('SegmentTemplate');
  const lists = inherited('SegmentList');
  const bases = inherited('SegmentBase');
  const drop = new Set(['SegmentTemplate', 'SegmentList', 'SegmentBase', 'BaseURL']);
  rep.children = rep.children.filter((c) => !drop.has(c.name));

  if (templates.length > 0) {
    const attrs = Object.assign({}, ...templates.map((t) => t.attrs)) as Record<string, string>;
    if (!attrs.media) throw unsupported('The DASH manifest has a segment template without media.');
    const timeline = deepest(templates, 'SegmentTimeline');
    const values = { RepresentationID: rep.attrs.id ?? '', Bandwidth: rep.attrs.bandwidth ?? '' };
    if (attrs.initialization) attrs.initialization = localInit(fillTemplate(attrs.initialization, values));
    const byTime = /\$Time(%0\d+d)?\$/.test(attrs.media);
    for (const s of listSegments(attrs, timeline, seconds)) {
      const url = resolve(fillTemplate(attrs.media, { ...values, Number: s.number, Time: s.time }));
      // The name must follow the local template below, so it cannot be shared between segments.
      files.files.push({ url, path: `${prefix}_${byTime ? s.time : s.number}.m4s` });
    }
    attrs.media = `${prefix}_$${byTime ? 'Time' : 'Number'}$.m4s`;
    delete attrs.index;
    rep.children.push({ name: 'SegmentTemplate', attrs, children: timeline ? [timeline] : [], text: '' });
  } else if (lists.length > 0) {
    const attrs = Object.assign({}, ...lists.map((l) => l.attrs)) as Record<string, string>;
    const source = lists.filter((l) => childOf(l, 'SegmentURL')).pop();
    const urls = source ? childrenOf(source, 'SegmentURL') : [];
    if (urls.length === 0) throw unsupported('The DASH manifest lists no video segments.');
    const init = deepest(lists, 'Initialization');
    const timeline = deepest(lists, 'SegmentTimeline');
    rep.children.push({
      name: 'SegmentList',
      attrs,
      text: '',
      children: [
        ...(init ? [{ ...init, attrs: { ...init.attrs, sourceURL: localInit(init.attrs.sourceURL ?? '') } }] : []),
        ...(timeline ? [timeline] : []),
        ...urls.map((u, i) => {
          const { index: _index, indexRange: _range, ...rest } = u.attrs;
          const media = files.add(resolve(u.attrs.media ?? ''), () => `${prefix}_${i}.m4s`);
          return { ...u, attrs: { ...rest, media } };
        }),
      ],
    });
  } else {
    const extension = kindOf(levels[levels.length - 2]!, rep) === 'text' ? 'vtt' : 'mp4';
    const path = files.add(resolve(''), () => `${prefix}.${extension}`);
    rep.children.unshift({ name: 'BaseURL', attrs: {}, children: [], text: path });
    const base = bases.pop();
    if (base) {
      const init = childOf(base, 'Initialization');
      const separate = init?.attrs.sourceURL;
      rep.children.push(
        separate
          ? { ...base, children: [{ ...init, attrs: { ...init.attrs, sourceURL: localInit(separate) } }] }
          : base,
      );
    }
  }
}

/** Plans one video quality plus the best version of every audio and subtitle track. */
export async function planDash(
  url: string,
  fetchText: FetchText,
  preferredHeight?: number | null,
): Promise<StreamPlan> {
  const loaded = await fetchText(url);
  let mpd: XmlNode;
  try {
    mpd = parseXml(loaded.text);
  } catch {
    throw unsupported('The server did not return a valid DASH manifest.');
  }
  if (mpd.name !== 'MPD') throw unsupported('The server did not return a valid DASH manifest.');
  if (mpd.attrs.type === 'dynamic') {
    throw new DownloadValidationError('LIVE_UNSUPPORTED', 'Live streams cannot be downloaded.');
  }

  const files = new FileList();
  const total = parseIsoDuration(mpd.attrs.mediaPresentationDuration);
  const periods = childrenOf(mpd, 'Period');
  const baseOf = (node: XmlNode, parent: string) => new URL(childOf(node, 'BaseURL')?.text.trim() ?? '', parent).href;
  const mpdBase = baseOf(mpd, loaded.url);
  let estimate = 0;
  let count = 0;
  let start = 0;

  periods.forEach((period, p) => {
    if (Object.keys(period.attrs).some((a) => a.endsWith(':href'))) {
      throw unsupported('This DASH manifest loads parts from elsewhere, which cannot be downloaded.');
    }
    start = parseIsoDuration(period.attrs.start) ?? start;
    const next = parseIsoDuration(periods[p + 1]?.attrs.start);
    const end = next ?? (p === periods.length - 1 ? total : null);
    const seconds = parseIsoDuration(period.attrs.duration) ?? (end === null ? null : end - start);
    const periodBase = baseOf(period, mpdBase);

    const options = childrenOf(period, 'AdaptationSet')
      .filter((set) => !isTrickMode(set))
      .flatMap((set) =>
        childrenOf(set, 'Representation').map((rep) => ({
          set,
          rep,
          kind: kindOf(set, rep),
          height: Number(rep.attrs.height ?? set.attrs.height) || 0,
          bandwidth: Number(rep.attrs.bandwidth) || 0,
        })),
      );
    const video = pickRendition(options.filter((o) => o.kind === 'video'), preferredHeight);
    const chosen = video ? [video] : [];
    for (const kind of ['audio', 'text']) {
      for (const set of new Set(options.filter((o) => o.kind === kind).map((o) => o.set))) {
        chosen.push(pickRendition(options.filter((o) => o.set === set))!);
      }
    }
    if (chosen.some((o) => isProtected(o.set) || isProtected(o.rep))) {
      throw new DownloadValidationError('DRM_UNSUPPORTED', 'DRM-protected streams cannot be downloaded.');
    }

    for (const { set, rep, bandwidth } of chosen) {
      const base = baseOf(rep, baseOf(set, periodBase));
      localize([period, set, rep], `r${count++}`, base, seconds, files);
      estimate += (bandwidth * (seconds ?? 0)) / 8;
    }

    // Shared segment details now live on each chosen representation.
    const shared = new Set(['SegmentTemplate', 'SegmentList', 'SegmentBase', 'BaseURL']);
    for (const { set, rep } of chosen) {
      set.children = [
        ...set.children.filter((c) => c.name !== 'Representation' && !shared.has(c.name)),
        rep,
      ];
    }
    period.children = [
      ...period.children.filter((c) => c.name !== 'AdaptationSet' && !shared.has(c.name)),
      ...chosen.map((o) => o.set),
    ];
    start += seconds ?? 0;
  });

  if (files.files.length === 0) throw unsupported('The DASH manifest lists no playable video.');
  mpd.children = mpd.children.filter((c) => c.name !== 'BaseURL' && c.name !== 'Location');
  return {
    texts: [{ path: 'index.mpd', text: `<?xml version="1.0" encoding="UTF-8"?>\n${writeXml(mpd)}\n` }],
    files: files.files,
    estimatedBytes: estimate > 0 ? Math.round(estimate) : null,
  };
}
