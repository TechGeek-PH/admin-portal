/* TechGeekPH Client Portal — Personal Details (Account > Personal Details).
   The live portal serves an older app.js (from the techgeekph-client worker) that has the Personal Details form in
   index.html but no code behind it, so "Save Personal Details" did nothing. This file loads the client's details
   into the form and saves changes to their client record.
   Data: client_portal_get_profile + client_portal_update_profile (session token checked by the database, which
   validates every field, writes only what changed and logs it in client_profile_change_log).
   If a newer app.js that has its own saveProfile() is ever served, this file steps aside. */
(() => {
  'use strict';
  if (window.__tgProfilePortal) return;
  window.__tgProfilePortal = true;

  const TOKEN_KEY = 'tg_client_portal_token';
  const $ = (id) => document.getElementById(id);
  const token = () => localStorage.getItem(TOKEN_KEY) || '';
  const FIELDS = {
    first_name: 'profileFirstName', middle_name: 'profileMiddleName', surname: 'profileSurname', phone: 'profilePhone',
    email: 'profileEmail', house_number: 'profileHouse', street_name: 'profileStreet', barangay: 'profileBarangay',
    city_municipality: 'profileCity', postal_code: 'profilePostal', country: 'profileCountry', landmark: 'profileLandmark',
    permanent_address: 'profilePermanentAddress',
  };
  const norm = (v) => String(v ?? '').trim();
  const st = { original: null, account: '', loading: false, saving: false, dirty: false };

  async function rpc(name, args) {
    const db = window.TechGeekSupabase;
    if (!db) throw new Error('The portal is still loading. Please try again in a moment.');
    const { data, error } = await db.rpc(name, args);
    if (error) throw error;
    return data;
  }

  function notice(text, kind = 'err') {
    const n = $('profileNotice');
    if (!n) return;
    n.textContent = text;
    n.className = text ? `notice show ${kind}` : 'notice';
  }

  function fill(p) {
    st.original = {};
    Object.entries(FIELDS).forEach(([k, id]) => {
      const v = p?.[k] ?? '';
      st.original[k] = norm(v);
      const el = $(id);
      if (el) el.value = v ?? '';
    });
    st.dirty = false;
  }

  function sessionEnded() {
    notice('Your session has expired. Please sign in again.');
    if (typeof window.showLogin === 'function') { try { localStorage.removeItem(TOKEN_KEY); window.showLogin(); } catch (_) { /* ignore */ } }
  }

  async function load(force = false) {
    if (!token() || st.loading || st.saving) return;
    const acc = ($('topAccount')?.textContent || '').trim();
    if (!force && st.original && acc === st.account) return;
    if (st.dirty && acc === st.account) return; // never wipe what the client is typing
    st.loading = true;
    try {
      const r = await rpc('client_portal_get_profile', { p_token: token() });
      if (!r?.ok) { if (r?.code === 'SESSION_INVALID') sessionEnded(); return; }
      fill(r.profile || {});
      st.account = acc;
    } catch (e) {
      console.error('Profile load error:', e);
    } finally {
      st.loading = false;
    }
  }

  async function save() {
    if (st.saving) return;
    notice('');
    if (!token()) return sessionEnded();
    if (!st.original) await load(true);
    if (!st.original) return notice("We couldn't load your details. Check your connection and try again.");
    const patch = {};
    Object.entries(FIELDS).forEach(([k, id]) => {
      const el = $(id);
      if (!el) return;
      const now = norm(el.value);
      if (now !== st.original[k]) patch[k] = now;
    });
    if (!Object.keys(patch).length) return notice('No changes to save.', 'ok');

    // Quick checks so the client sees the problem right away (the database checks everything again).
    if ('first_name' in patch && !patch.first_name) return notice('First name cannot be blank.');
    if ('surname' in patch && !patch.surname) return notice('Surname cannot be blank.');
    if ('phone' in patch) {
      const digits = patch.phone.replace(/\D/g, '').replace(/^63(?=9\d{9}$)/, '0');
      if (!/^09\d{9}$/.test(digits)) return notice('Enter a valid 11-digit Philippine mobile number starting with 09.');
      patch.phone = digits;
    }
    if (patch.email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(patch.email)) return notice('Enter a valid email address.');

    const btn = $('profileSaveBtn');
    st.saving = true;
    if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    try {
      const r = await rpc('client_portal_update_profile', { p_token: token(), p_profile: patch });
      if (!r?.ok) {
        if (r?.code === 'SESSION_INVALID') return sessionEnded();
        return notice(r?.message || 'Unable to update your details right now.');
      }
      fill(r.profile || { ...st.original, ...patch });
      let text = r.no_change ? 'No changes to save.' : (r.message || 'Personal details updated successfully.');
      if (!r.no_change && 'phone' in patch) text += ` Use ${patch.phone} the next time you sign in.`;
      notice(text, 'ok');
      // Refresh the rest of the page (name in the header, Account & Service Information).
      if (!r.no_change && typeof window.load === 'function') { try { window.load(false); } catch (_) { /* ignore */ } }
    } catch (e) {
      notice(e?.message || 'Unable to update your details right now. Please try again.');
    } finally {
      st.saving = false;
      if (btn) { btn.disabled = false; btn.textContent = 'Save Personal Details'; }
    }
  }

  function start() {
    if (!window.TechGeekSupabase || !$('profileSaveBtn')) { setTimeout(start, 200); return; }
    if (typeof window.saveProfile === 'function') return; // a newer app.js handles this form itself
    $('profileSaveBtn').addEventListener('click', (e) => { e.preventDefault(); save(); });
    Object.values(FIELDS).forEach((id) => $(id)?.addEventListener('input', () => { st.dirty = true; }));
    load(true);
    const top = $('topAccount');
    if (top) new MutationObserver(() => {
      const acc = (top.textContent || '').trim();
      if (acc && acc !== st.account) { st.dirty = false; load(true); }
    }).observe(top, { childList: true, characterData: true, subtree: true });
    // Opening Account / Profile re-reads the record (unless the client has unsaved typing).
    document.addEventListener('click', (e) => {
      if (e.target.closest && e.target.closest('[data-pane="accountPane"]')) setTimeout(() => load(true), 50);
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) load(false); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
