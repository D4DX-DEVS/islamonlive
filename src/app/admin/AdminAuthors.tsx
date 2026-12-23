"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { PHOTO_LIMIT_BYTES } from "@/lib/admin-upload";
import { FilterSelect, pageNumbers, RowMenu, type MenuEntry } from "./AdminArticles";
import Avatar from "./avatar";
import ConfirmDialog from "./ConfirmDialog";
import { CardTitle, FieldLabel } from "./form-parts";
import HtmlEditor from "./HtmlEditor";
import { Icon, type IconName } from "./icons";
import ImageEditor, { canEditImage } from "./ImageEditor";
import { useObjectUrl } from "./media-client";
import { Select } from "./Select";
import { cardClass, inputClass, Skeleton, type Author } from "./ui";

/* eslint-disable @next/next/no-img-element -- the chosen photo is a local blob, not an app image */

const PER_PAGE = 10;
/** Matches MAX_AUTHORS_PER_DELETE on the server. */
const DELETE_LIMIT = 50;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

const roleOptions = [["", "All roles"], ["administrator", "Administrator"], ["editor", "Editor"], ["author", "Author"]];
const statusOptions = [["", "All status"], ["active", "Active"], ["inactive", "Inactive"]];
const sortOptions = [["name", "Sort: Name (A–Z)"], ["name-desc", "Sort: Name (Z–A)"], ["newest", "Sort: Newest first"], ["oldest", "Sort: Oldest first"], ["role", "Sort: Role"], ["articles", "Sort: Most articles"], ["articles-asc", "Sort: Fewest articles"]];

const roleRank = ["administrator", "editor", "author"];
const roleStyle: Record<string, string> = { administrator: "bg-violet-100 text-violet-700", editor: "bg-sky-100 text-sky-700", author: "bg-slate-100 text-slate-600" };

/** The most senior of a user's roles. */
const roleOf = (author: Author) => roleRank.find((role) => author.roles?.includes(role)) ?? author.roles?.[0] ?? "author";
const roleLabel = (role: string) => `${role[0].toUpperCase()}${role.slice(1)}`;

/** The authors about to be deleted; `usage` is null until what they own has been counted. */
type Deleting = { list: Author[]; skipped: number; usage: { articles: number; pages: number; media: number } | null; problem: string };
const countOf = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;

type Activity = { days: number; active: Set<number> };
/** Only authors (bylines) are created here; editors and administrators who sign in are added on the Team page. */
const emptyForm = { name: "", username: "", email: "", description: "" };
type Filters = { search: string; role: string; status: string; sort: string; page: number };
const emptyFilters: Filters = { search: "", role: "", status: "", sort: "name", page: 1 };

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

function AuthorsSkeleton() {
  return <div aria-busy="true" aria-label="Loading authors" className="space-y-5 sm:space-y-6"><div className="space-y-2"><Skeleton className="h-3 w-24" /><Skeleton className="h-9 w-64 max-w-full" /><Skeleton className="h-4 w-96 max-w-full" /></div><div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]"><div className={`${cardClass} space-y-4`}><Skeleton className="h-8 w-40" /><div className="grid gap-4 sm:grid-cols-[10rem_1fr]"><Skeleton className="h-44 w-full" /><div className="space-y-4">{Array.from({ length: 3 }, (_, index) => <Skeleton className="h-11 w-full" key={index} />)}</div></div><Skeleton className="h-11 w-full" /><Skeleton className="h-36 w-full" /></div><div className={cardClass}><Skeleton className="h-8 w-56" /><div className="mt-4 grid gap-3 sm:grid-cols-3"><Skeleton className="h-11 w-full sm:col-span-3" />{Array.from({ length: 3 }, (_, index) => <Skeleton className="h-11 w-full" key={index} />)}</div><div className="mt-5 space-y-4">{Array.from({ length: 6 }, (_, index) => <div className="flex items-center gap-3" key={index}><Skeleton className="h-10 w-10 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /></div><Skeleton className="h-6 w-20" /></div>)}</div></div></div></div>;
}

function PhotoPicker({ file, current, problem, onChange }: { file: File | null; /** The saved photo, shown while editing until a new one is chosen. */ current?: string | null; problem: string; onChange: (file: File | null) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const preview = useObjectUrl(file);
  const [dragging, setDragging] = useState(false);
  const [editing, setEditing] = useState<File | null>(null);
  // a picked photo opens the editor square-cropped; the parent checks type and size on what comes out
  const choose = (next: File | null) => { if (next && canEditImage(next) && PHOTO_TYPES.includes(next.type)) setEditing(next); else onChange(next); };
  return <div>
    <FieldLabel>Profile photo</FieldLabel>
    {editing && <ImageEditor file={editing} initialAspect={1} onApply={(edited) => { setEditing(null); onChange(edited); }} onCancel={() => setEditing(null)} />}
    <input ref={inputRef} className="hidden" type="file" accept={PHOTO_TYPES.join(",")} onChange={(event) => { choose(event.target.files?.[0] ?? null); event.target.value = ""; }} />
    {file ? <div className="mt-2 flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50/50 px-3 py-4 text-center">
      {preview ? <img src={preview} alt="Selected profile photo" className="h-24 w-24 rounded-full object-cover ring-2 ring-white shadow" /> : <span className="h-24 w-24 rounded-full bg-slate-200" />}
      <p className="mt-2 max-w-full break-all text-xs text-slate-500">{file.name} · {Math.ceil(file.size / 1024).toLocaleString()} KB</p>
      <div className="mt-3 flex gap-2">{canEditImage(file) && <button type="button" onClick={() => setEditing(file)} className="min-h-9 rounded-lg border border-violet-300 bg-white px-3 text-xs font-semibold text-violet-700 hover:bg-violet-50">Edit</button>}<button type="button" onClick={() => inputRef.current?.click()} className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold hover:bg-slate-50">Change</button><button type="button" onClick={() => onChange(null)} className="min-h-9 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50">Remove</button></div>
    </div> : current ? <div className="mt-2 flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50/50 px-3 py-4 text-center">
      <img src={current} alt="Current profile photo" className="h-24 w-24 rounded-full object-cover ring-2 ring-white shadow" />
      <p className="mt-2 text-xs text-slate-500">Current photo</p>
      <button type="button" onClick={() => inputRef.current?.click()} className="mt-3 min-h-9 rounded-lg border border-violet-300 bg-white px-3 text-xs font-semibold text-violet-700 hover:bg-violet-50">Change photo</button>
    </div> : <div role="button" tabIndex={0} aria-label="Upload a profile photo" onClick={() => inputRef.current?.click()} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); inputRef.current?.click(); } }} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); choose(event.dataTransfer.files?.[0] ?? null); }} className={`mt-2 flex min-h-44 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-3 py-5 text-center transition ${dragging ? "border-violet-500 bg-violet-100/60" : "border-violet-300 bg-violet-50/40 hover:bg-violet-50"}`}>
      <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-violet-100 text-violet-500"><Icon name="user" className="h-8 w-8" /><span className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-violet-700 text-white ring-2 ring-white"><Icon name="plus" className="h-3.5 w-3.5" strokeWidth={2.4} /></span></span>
      <p className="mt-3 text-sm font-semibold text-slate-900">Upload photo</p>
      <p className="mt-0.5 text-[11px] leading-snug text-slate-500">PNG, JPG or WebP<br />(Max 2 MB)</p>
    </div>}
    {problem && <p role="alert" className="mt-2 text-xs text-red-700">{problem}</p>}
  </div>;
}

function IconField({ label, icon, children }: { label: string; icon: IconName; children: React.ReactNode }) {
  return <label className="block"><FieldLabel required>{label}</FieldLabel><span className="relative mt-2 block"><Icon name={icon} className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-500" />{children}</span></label>;
}

function RolePill({ author }: { author: Author }) {
  const role = roleOf(author);
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${roleStyle[role] ?? roleStyle.author}`}>{roleLabel(role)}</span>;
}

/** The author's article total; opens their articles. */
function ArticleCount({ author, onOpen, className = "" }: { author: Author; onOpen: (authorId: number) => void; className?: string }) {
  if (author.articles === undefined) return null;
  const text = countOf(author.articles, "article");
  if (!author.articles) return <span className={`text-xs text-slate-400 ${className}`}>{text}</span>;
  return <button type="button" onClick={() => onOpen(author.id)} title={`View ${author.name}'s articles`} className={`text-left text-xs font-semibold text-slate-700 hover:text-violet-700 hover:underline ${className}`}>{text}</button>;
}

/** Nothing until the activity has loaded, so a pill never claims more than is known. */
function StatusPill({ author, activity }: { author: Author; activity: Activity | null }) {
  if (!activity) return null;
  const active = activity.active.has(author.id);
  return <span title={`${active ? "Published" : "Has not published"} an article in the last ${activity.days} days`} className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${active ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{active ? "Active" : "Inactive"}</span>;
}

function download(name: string, text: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([`﻿${text}`], { type: "text/csv;charset=utf-8" }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

export default function Authors({ authors, refresh, loading, error, wordpressAdmin, onViewArticles, canCreate = true }: { /** Administrators create authors; editors only browse. */ canCreate?: boolean; authors: Author[]; refresh: () => void; loading: boolean; error?: string; wordpressAdmin: boolean; onViewArticles: (authorId: number) => void }) {
  const [form, setForm] = useState(emptyForm);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoProblem, setPhotoProblem] = useState("");
  const [editing, setEditing] = useState<Author | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "warn" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [notice, setNotice] = useState("");
  const [activity, setActivity] = useState<Activity | null>(null);
  const [deleting, setDeleting] = useState<Deleting | null>(null);
  const [heir, setHeir] = useState("");

  // Whether each author is active comes from recent articles; it loads after the list so the list is never held up.
  useEffect(() => {
    let cancelled = false;
    void fetch("/api/admin/authors/activity/", { cache: "no-store" }).then(async (response) => {
      const body = await response.json().catch(() => null);
      if (!cancelled && response.ok && Array.isArray(body?.activeIds)) setActivity({ days: Number(body.days) || 90, active: new Set<number>(body.activeIds) });
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [authors]);

  function choosePhoto(file: File | null) {
    setPhotoProblem("");
    if (file && !PHOTO_TYPES.includes(file.type)) { setPhotoProblem("Use a PNG, JPG or WebP image."); return; }
    if (file && file.size > PHOTO_LIMIT_BYTES) { setPhotoProblem(`That photo is ${(file.size / 1_048_576).toFixed(1)} MB; the limit is 2 MB.`); return; }
    setPhoto(file);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true); setMessage(null);
    const data = new FormData();
    for (const [key, value] of Object.entries(form)) data.set(key, value);
    if (editing) data.set("id", String(editing.id));
    if (photo) data.set("photo", photo);
    try {
      const response = await fetch("/api/admin/authors/", { method: editing ? "PUT" : "POST", body: data });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage({ kind: "error", text: body.error || (editing ? "Could not save the profile" : "Could not create author") }); return; }
      setMessage(body.warning ? { kind: "warn", text: body.warning } : { kind: "ok", text: editing ? `${form.name}'s profile was saved.` : "Author created successfully." });
      setForm(emptyForm); setPhoto(null); setEditing(null);
      refresh();
    } catch { setMessage({ kind: "error", text: "Could not reach the author service." }); }
    finally { setSaving(false); }
  }

  const filtered = useMemo(() => {
    const needle = filters.search.trim().toLocaleLowerCase();
    const rows = authors.filter((item) => (!needle || `${item.name} ${item.slug || ""} ${item.email || ""}`.toLocaleLowerCase().includes(needle))
      && (!filters.role || roleOf(item) === filters.role)
      && (!filters.status || (activity ? activity.active.has(item.id) === (filters.status === "active") : true)));
    const byName = (a: Author, b: Author) => collator.compare(a.name, b.name);
    const order: Record<string, (a: Author, b: Author) => number> = {
      name: byName,
      "name-desc": (a, b) => byName(b, a),
      newest: (a, b) => (b.registered_date || "").localeCompare(a.registered_date || "") || byName(a, b),
      oldest: (a, b) => (a.registered_date || "").localeCompare(b.registered_date || "") || byName(a, b),
      role: (a, b) => roleRank.indexOf(roleOf(a)) - roleRank.indexOf(roleOf(b)) || byName(a, b),
      articles: (a, b) => (b.articles ?? 0) - (a.articles ?? 0) || byName(a, b),
      "articles-asc": (a, b) => (a.articles ?? 0) - (b.articles ?? 0) || byName(a, b),
    };
    return [...rows].sort(order[filters.sort] ?? byName);
  }, [authors, filters, activity]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const page = Math.min(filters.page, totalPages);
  const shown = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const isFiltered = Boolean(filters.search || filters.role || filters.status);
  const allShownSelected = shown.length > 0 && shown.every((item) => selected.has(item.id));
  const chosen = authors.filter((item) => selected.has(item.id));

  function apply(patch: Partial<Filters>) { setFilters((current) => ({ ...current, page: 1, ...patch })); }
  function toggle(id: number) { setSelected((current) => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next; }); }
  function toggleShown() { setSelected((current) => { const next = new Set(current); for (const item of shown) { if (allShownSelected) next.delete(item.id); else next.add(item.id); } return next; }); }

  async function copyEmails(list: Author[]) {
    const emails = list.flatMap((item) => (item.email ? [item.email] : []));
    try { await navigator.clipboard.writeText(emails.join(", ")); setNotice(emails.length === 1 ? "Copied 1 email address." : `Copied ${emails.length.toLocaleString()} email addresses.`); }
    catch { setNotice("Your browser did not allow copying. Select the address and copy it by hand."); }
  }
  function exportCsv(list: Author[]) {
    const cell = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const lines = [["Name", "Username", "Email", "Role", "Status", "Articles", "Registered"].map(cell).join(",")];
    for (const item of list) lines.push([item.name, item.slug || "", item.email || "", roleLabel(roleOf(item)), activity ? (activity.active.has(item.id) ? "Active" : "Inactive") : "", item.articles === undefined ? "" : String(item.articles), item.registered_date ? item.registered_date.slice(0, 10) : ""].map(cell).join(","));
    download("authors.csv", lines.join("\r\n"));
    setNotice(`Exported ${list.length.toLocaleString()} ${list.length === 1 ? "author" : "authors"}.`);
  }
  function startEdit(item: Author) {
    setEditing(item); setPhoto(null); setPhotoProblem(""); setMessage(null);
    setForm({ name: item.name, username: item.slug || "", email: item.email || "", description: item.description || "" });
    document.getElementById("author-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function cancelEdit() { setEditing(null); setForm(emptyForm); setPhoto(null); setPhotoProblem(""); setMessage(null); }
  const canDelete = canCreate && !wordpressAdmin;
  async function startDelete(list: Author[]) {
    // editors and administrators are removed on the Team page
    const targets = list.filter((item) => roleOf(item) === "author");
    if (!targets.length || targets.length > DELETE_LIMIT) { setNotice(targets.length ? `Delete at most ${DELETE_LIMIT} authors at a time.` : "Editors and administrators are removed on the Team page."); return; }
    const opened: Deleting = { list: targets, skipped: list.length - targets.length, usage: null, problem: "" };
    setNotice(""); setHeir(""); setDeleting(opened);
    let result: Partial<Deleting>;
    try {
      const response = await fetch(`/api/admin/authors/usage/?ids=${targets.map((item) => item.id).join(",")}`, { cache: "no-store" });
      const body = await response.json().catch(() => null);
      result = response.ok && body ? { usage: body } : { problem: body?.error || "Could not check this author's articles." };
    } catch { result = { problem: "Could not reach the author service." }; }
    // ignored when the dialog was closed or opened for someone else meanwhile
    setDeleting((current) => (current?.list === targets ? { ...current, ...result } : current));
  }
  async function confirmDelete() {
    if (!deleting) return;
    if (!deleting.usage) throw new Error(deleting.problem ? `${deleting.problem} Close this and try again.` : "Still counting the articles. Try again in a moment.");
    if (ownsContent && !heir) throw new Error("Choose who the articles move to first.");
    const ids = deleting.list.map((item) => item.id);
    const response = await fetch("/api/admin/authors/", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, ...(heir ? { reassignTo: Number(heir) } : {}) }) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || "The author could not be deleted.");
    const who = ids.length === 1 ? deleting.list[0].name : `${ids.length} authors`;
    const heirName = authors.find((item) => String(item.id) === heir)?.name;
    setNotice(`Deleted ${who}.${body.moved && heirName ? ` ${countOf(body.moved, "article")} moved to ${heirName}.` : ""}`);
    setSelected((current) => new Set([...current].filter((id) => !ids.includes(id))));
    if (editing && ids.includes(editing.id)) cancelEdit();
    setDeleting(null);
    refresh();
  }
  const usage = deleting?.usage;
  const ownsContent = Boolean(usage && usage.articles + usage.pages + usage.media > 0);
  const owned = usage ? [usage.articles && countOf(usage.articles, "article"), usage.pages && countOf(usage.pages, "page"), usage.media && countOf(usage.media, "media file")].filter(Boolean).join(", ") : "";
  const heirOptions = useMemo(() => {
    if (!deleting) return [];
    const leaving = new Set(deleting.list.map((item) => item.id));
    return [{ value: "", label: "Choose an author…" }, ...authors.filter((item) => !leaving.has(item.id)).sort((a, b) => collator.compare(a.name, b.name)).map((item) => ({ value: String(item.id), label: item.name, searchText: `${item.slug ?? ""} ${item.email ?? ""}` }))];
  }, [authors, deleting]);

  function menuFor(item: Author): MenuEntry[] {
    const entries: MenuEntry[] = [{ label: "View articles", icon: "doc", onSelect: () => onViewArticles(item.id) }];
    if (canCreate) entries.unshift({ label: "Edit profile", icon: "pencil", onSelect: () => startEdit(item) });
    if (item.email) entries.push({ label: "Copy email", icon: "copy", onSelect: () => void copyEmails([item]) });
    if (wordpressAdmin) entries.push({ label: "Open in WordPress", icon: "external", href: `/wp-admin/user-edit.php?user_id=${item.id}` });
    if (canDelete && roleOf(item) === "author") entries.push({ label: "Delete author", icon: "trash", danger: true, onSelect: () => void startDelete([item]) });
    return entries;
  }

  if (loading) return <AuthorsSkeleton />;
  const numbers = pageNumbers(page, totalPages);
  const messageStyle = { ok: "bg-violet-50 text-violet-800", warn: "bg-amber-50 text-amber-800", error: "bg-red-50 text-red-700" };
  const checkbox = "h-4 w-4 shrink-0 rounded border-slate-300 accent-violet-700";

  return <div className="space-y-5 sm:space-y-6">
    <div>
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm text-slate-500"><span>Authors</span><Icon name="chevronRight" className="h-3.5 w-3.5" strokeWidth={2} /><span className="font-medium text-slate-900">{canCreate ? "Create author" : "All authors"}</span></nav>
      <p className="pill mt-4 text-xs font-bold uppercase tracking-[0.18em] text-violet-700">Authors</p>
      <h1 className="mt-2 text-2xl font-extrabold text-[#12093a] sm:text-3xl">Authors and editors</h1>
      <p className="mt-1.5 text-sm text-slate-500">{canCreate ? "Create and edit author profiles: the name, photo and bio shown on their articles. Editors and administrators who sign in are managed on the Team page." : "Everyone with a byline, plus the editors and administrators. Only administrators can add authors."}</p>
    </div>

    <div className={`grid grid-cols-[minmax(0,1fr)] items-start gap-5 ${canCreate ? "xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]" : ""}`}>
      {canCreate && <form id="author-form" onSubmit={(event) => void submit(event)} className={`${cardClass} scroll-mt-24 space-y-5`}>
        <div className="flex items-center justify-between gap-3"><CardTitle icon="users">{editing ? `Edit ${editing.name}` : "Create author"}</CardTitle>{editing && <button type="button" onClick={cancelEdit} className="min-h-9 shrink-0 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>}</div>
        <div className="grid gap-5 sm:grid-cols-[10.5rem_minmax(0,1fr)]">
          <PhotoPicker file={photo} current={editing?.avatar} problem={photoProblem} onChange={choosePhoto} />
          <div className="space-y-4">
            <label className="block"><FieldLabel required>Display name</FieldLabel><input className={`${inputClass} mt-2`} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Enter display name" required /></label>
            <label className="block"><FieldLabel required>Username</FieldLabel><input className={`${inputClass} mt-2 disabled:bg-slate-50 disabled:text-slate-500`} value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} placeholder="Enter username" autoComplete="off" required disabled={Boolean(editing)} /><span className="mt-1.5 block text-xs text-slate-500">{editing ? "The username cannot be changed." : "A unique user name for the author."}</span></label>
            <IconField label="Email" icon="mail"><input className={`${inputClass} pl-10`} type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="example@mail.com" autoComplete="off" required /></IconField>
          </div>
        </div>
        <HtmlEditor compact label="Bio" placeholder="Write a short bio about the author…" value={form.description} onChange={(description) => setForm({ ...form, description })} minHeight="min-h-28 sm:min-h-32" />
        {message && <p role={message.kind === "error" ? "alert" : "status"} className={`rounded-xl px-3 py-2 text-sm ${messageStyle[message.kind]}`}>{message.text}</p>}
        <div className="flex flex-col gap-3 rounded-xl bg-violet-50/70 p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div className="flex items-start gap-3 text-xs leading-snug text-slate-600"><Icon name="info" className="mt-0.5 h-[18px] w-[18px] shrink-0 text-violet-600" /><p><span className="block font-medium text-slate-800">{editing ? `Editing the profile of this ${roleLabel(roleOf(editing)).toLowerCase()}.` : "Creates an author byline."}</span>{editing ? "Their role and sign-in are not changed; those are on the Team page." : "Authors cannot sign in. Add editors and administrators on the Team page."}</p></div>
          <button disabled={saving} className="flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[linear-gradient(90deg,#7c3aed,#6d28d9)] px-5 text-sm font-bold text-white shadow-[0_10px_22px_-10px_rgba(109,40,217,0.8)] transition hover:brightness-110 disabled:opacity-60"><Icon name="users" className="h-[18px] w-[18px]" />{editing ? (saving ? "Saving…" : "Save changes") : saving ? "Creating…" : "Create author"}</button>
        </div>
      </form>}

      <section className={`${cardClass} @container`}>
        <div className="flex items-center justify-between gap-3"><CardTitle icon="users">Existing authors and editors</CardTitle><span className="shrink-0 text-sm text-slate-500">{authors.length.toLocaleString()} users</span></div>
        {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="mt-4 grid gap-3 @md:grid-cols-3">
          <label className="relative block @md:col-span-3"><span className="sr-only">Search authors</span><Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-500" /><input type="search" className={`${inputClass} pl-10 [&::-webkit-search-cancel-button]:hidden`} value={filters.search} onChange={(event) => apply({ search: event.target.value })} placeholder="Search authors by name or email…" /></label>
          <FilterSelect label="Filter by role" value={filters.role} onChange={(role) => apply({ role })} options={roleOptions} />
          <FilterSelect label={activity ? "Filter by status" : "Filter by status (loading)"} value={filters.status} onChange={(status) => apply({ status })} options={statusOptions} />
          <FilterSelect label="Sort authors" value={filters.sort} onChange={(sort) => apply({ sort })} options={sortOptions} />
        </div>

        <div className="mt-4 flex min-h-9 flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 text-xs text-slate-500">
          <label className="flex items-center gap-3"><input type="checkbox" className={checkbox} checked={allShownSelected} disabled={!shown.length} onChange={toggleShown} /><span>{selected.size ? `${selected.size.toLocaleString()} selected` : "Select all on this page"}</span></label>
          {selected.size > 0 && <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void copyEmails(chosen)} className="flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 font-semibold text-slate-700 hover:bg-slate-50"><Icon name="copy" className="h-4 w-4" />Copy emails</button>
            <button type="button" onClick={() => exportCsv(chosen)} className="flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 font-semibold text-slate-700 hover:bg-slate-50"><Icon name="download" className="h-4 w-4" />Export CSV</button>
            {canDelete && <button type="button" onClick={() => void startDelete(chosen)} className="flex min-h-8 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 font-semibold text-red-700 hover:bg-red-50"><Icon name="trash" className="h-4 w-4" />Delete</button>}
            <button type="button" onClick={() => setSelected(new Set())} className="min-h-8 px-1.5 font-semibold text-violet-700 hover:underline">Clear</button>
          </div>}
        </div>
        {notice && <p role="status" className="mt-3 rounded-xl bg-violet-50 px-3 py-2 text-sm text-violet-800">{notice}</p>}

        {shown.length
          ? <ul className="divide-y divide-slate-100">{shown.map((item) => <li key={item.id} className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-x-3 py-3 @[38rem]:grid-cols-[auto_auto_minmax(0,1fr)_5.5rem_6.5rem_4.5rem_auto]">
            <input type="checkbox" className={checkbox} aria-label={`Select ${item.name}`} checked={selected.has(item.id)} onChange={() => toggle(item.id)} />
            <Avatar src={item.avatar} className="h-10 w-10" />
            <div className="min-w-0">
              <p className="break-words text-sm font-semibold leading-snug text-[#12093a]">{item.name}</p>
              <p className="break-all text-xs text-slate-500">{item.slug || item.id}{item.email ? ` · ${item.email}` : ""}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 @[38rem]:hidden"><RolePill author={item} /><StatusPill author={item} activity={activity} /><ArticleCount author={item} onOpen={onViewArticles} /></div>
            </div>
            <span className="hidden @[38rem]:block"><ArticleCount author={item} onOpen={onViewArticles} /></span>
            <span className="hidden @[38rem]:block"><RolePill author={item} /></span>
            <span className="hidden @[38rem]:block"><StatusPill author={item} activity={activity} /></span>
            <RowMenu title={item.name} entries={menuFor(item)} />
          </li>)}</ul>
          : <div className="mt-4 rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center text-sm text-slate-500">{isFiltered ? "No authors match these filters." : "No authors found."}{isFiltered && <button type="button" onClick={() => setFilters(emptyFilters)} className="ml-2 font-semibold text-violet-700 hover:underline">Reset filters</button>}</div>}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-slate-500">
          <span>{filtered.length ? `Showing ${((page - 1) * PER_PAGE + 1).toLocaleString()}–${Math.min(page * PER_PAGE, filtered.length).toLocaleString()} of ${filtered.length.toLocaleString()} authors` : "Showing 0 authors"}</span>
          <nav aria-label="Pagination" className="flex items-center gap-1.5">
            <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => setFilters((current) => ({ ...current, page: page - 1 }))} className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"><Icon name="chevronLeft" className="h-4 w-4" strokeWidth={2} /></button>
            {numbers.map((entry, index) => entry === "…"
              ? <span key={`gap-${index}`} aria-hidden className="px-1 text-slate-400">…</span>
              : <button type="button" key={entry} aria-current={entry === page ? "page" : undefined} onClick={() => setFilters((current) => ({ ...current, page: entry }))} className={`hidden h-9 min-w-9 items-center justify-center rounded-lg px-2 text-xs font-semibold transition sm:flex ${entry === page ? "bg-violet-700 text-white shadow-[0_8px_16px_-8px_rgba(109,40,217,0.8)]" : "text-slate-700 hover:bg-slate-100"}`}>{entry.toLocaleString()}</button>)}
            <button type="button" aria-label="Next page" disabled={page >= totalPages} onClick={() => setFilters((current) => ({ ...current, page: page + 1 }))} className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"><Icon name="chevronRight" className="h-4 w-4" strokeWidth={2} /></button>
          </nav>
        </div>
        {activity && <p className="mt-3 text-[11px] text-slate-400">Active means the author published an article in the last {activity.days} days.</p>}
      </section>
    </div>
    <ConfirmDialog open={Boolean(deleting)} tone="danger"
      title={deleting?.list.length === 1 ? `Delete ${deleting.list[0].name}?` : `Delete ${deleting?.list.length ?? 0} authors?`}
      body={<>The profile, photo and bio are removed, and the author&apos;s page on the site stops working. This cannot be undone. Articles are never deleted.{deleting?.skipped ? ` ${countOf(deleting.skipped, "selected editor or administrator is", "selected editors and administrators are")} left out; remove them on the Team page.` : ""}</>}
      details={deleting && (deleting.problem
        ? <p role="alert" className="text-red-700">{deleting.problem}</p>
        : !usage ? <p role="status">Counting articles…</p>
          : !ownsContent ? <p>No articles to move.</p>
            : <><p className="font-semibold">Move {owned} to</p><p className="mb-2 mt-0.5 text-xs text-slate-500">Drafts and trashed articles are included. The new author&apos;s name will show on them.</p><Select label="Author to receive the articles" value={heir} onChange={setHeir} options={heirOptions} /></>)}
      confirmLabel={ownsContent ? "Move and delete" : "Delete"} pendingLabel="Deleting…" onConfirm={confirmDelete} onCancel={() => setDeleting(null)} />
  </div>;
}
/* eslint-enable @next/next/no-img-element */
