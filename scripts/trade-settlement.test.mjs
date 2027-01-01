import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { createEngine } from '../../sim/core/engine.mjs';
import { referenceFeatures, verifyReferenceBuild } from './reference-build.mjs';
import { shinyBoardThresholds, shinyPlayerEstimate, shinySystemRate, shinyPosting033 } from './reference-trade.mjs';
import { marketSnapshot } from './reference-special.mjs';

const cacheDir = process.env.REFERENCE_TRADE_CACHE || fileURLToPath(new URL('../../cache/', import.meta.url));
const inputs = await Promise.allSettled(['app.js', 'manifest.json'].map(p => readFile(join(cacheDir, p), 'utf8')));
const errors = inputs.filter(x => x.status === 'rejected');
if (errors.length) throw new AggregateError(errors.map(x => x.reason));
const src = inputs[0].value;
const ref = verifyReferenceBuild(src, JSON.parse(inputs[1].value));
const minute = 60000;
const start = Date.parse('2026-12-19T15:59:00Z');
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-10, `${x} ≠ ${y}`);

// Extract only verified client functions. Use local state and a synthetic clock;
// UI rendering, persistent storage, accounts and network calls are not needed.
function part(start, end) {
  const i = src.indexOf(start), j = src.indexOf(end, i + start.length);
  assert.ok(i >= 0 && j > i, `原版交换函数已变更：${start} … ${end}`);
  return src.slice(i, j);
}

if (referenceFeatures(ref).tradeMarket) {
  const { g } = await createEngine({ autoUpdate: false, cacheDir });
  const wt = g.WorldTrade;
  // Pinned builds use different local names for these functions.
  const v32 = ref.build === 'd26d21e3d6';
  const v32b = ref.sha256 === '84d26a2ecc717f1928f64b7470f8b66652a7e8346cae6fb7f8c07fb768cbfe40';
  const v41 = ref.build === '8d943327fc';
  const v401 = ref.build === 'facbf5cb7b';
  const v351 = ref.build === 'ab134b0fa7';
  const v35 = v41 || v401 || v351 || ref.build === '4683d5b759';
  const v342 = v35 || ref.build === '89eb0ac82c';
  const v341 = v342 || ref.build === '2211e63b0a';
  const v332 = v341 || ref.build === 'e2057e16bb';
  const hotfix = ref.sha256 === 'c66a5bfb2905558a9461b7262ca97c0689b6693031aa5c8d346c11de140b5734';
  const keepRate = v341 || hotfix ? .15 : .05;
  const v33 = ref.build === '85caf67db8' || v332;
  const v313 = ref.build === '9e78ef7b17' || v32 || v33;
  const firstRate = v313 ? [0, .06, .13, .8] : [0, .07, .17, .8];
  const floorRate = v313 ? [0, .009, .009, .12] : [0, .012, .012, .12];
  const v311 = ref.build === '3d4b31f6fd';
  const v31 = ref.build === '3414d6b575';
  const current = ref.build === '34d9d7d808';
  const player = new Script(v41 ? `
    const ${part('zt=(M,Q)=>(Array.isArray(M)?M[Q??2]:M)||0,X=', 'const L=(M="")=>`<i class="ot-wish-ic')}
    const ${part('B=[5,20],Qe=()', ',tt=(M,Q)=>M==null?')};
    const ${part('Se=M=>oe.regionOfDex(M),Ne=()=>', ',Ce=M=>!!a.CONFIG.SOLO')};
    const ${part('$t=()=>!!oe.S.link;let Le=null;', ',et=M=>{const Q=Math.max(0,Math.ceil')};
    const ${part('na=M=>Math.round(oe.tradeFee(M)/2)', ',Kt=(M,Q)=>')};
    ${part('function hs(M){const Q=new Set([...oe.S.mons', 'const ws=()=>`pokecatch-trades-sp-')}
    ${part('const wn=new Map;function za(M){const Q=Ne()', 'let Jn=null;function Vn()')}
    ${part('function Zt(M){rt(M);const Q=oe.putInMon', 'async function Ga(){const M=oe.S.tradeOut')}
    ${part('const Ws=M=>{M?.paid>0&&(', ',uo=M=>{M.fee>0&&(')};
    ${part('async function pi(M=oe.S.tradeOut)', 'let qr=!1;async function xi')}
    ({ post:hn, check:ye, settle:Cn, withdraw:pi, demand:st, available:Be, full:Gt,
       fee:na, wish:q, mystery:fs, boardMystery:tn, roll:la, sameSide:Me })` : v401 ? `
    const ${part('Jt=(w,B)=>(Array.isArray(w)?w[B??2]:w)||0,H=', 'const I=(w="")=>`<i class="ot-wish-ic')}
    const ${part('z=[5,20],Be=()', ',ze=(w,B)=>w==null?')};
    const ${part('ye=w=>ie.regionOfDex(w),Ae=()=>', ',We=w=>!!t.CONFIG.SOLO')};
    const ${part('At=()=>!!ie.S.link;let Ve=null;', ',at=w=>{const B=Math.max(0,Math.ceil')};
    const ${part('sa=w=>Math.round(ie.tradeFee(w)/2)', ',Kt=(w,B)=>')};
    ${part('function bs(w){const B=new Set([...ie.S.mons', 'const js=()=>`pokecatch-trades-sp-')}
    ${part('const ka=new Map;function Ja(w){const B=Ae()', 'let Do=null;function or()')}
    ${part('function Qt(w){lt(w);const B=ie.putInMon', 'async function La(){const w=ie.S.tradeOut')}
    ${part('const uo=w=>{w?.paid>0&&(', ',Wo=w=>{w.fee>0&&(')};
    ${part('async function Yi(w=ie.S.tradeOut)', 'let Vi=!1;async function je')}
    ({ post:Oo, check:we, settle:Io, withdraw:Yi, demand:st, available:et, full:Ct,
       fee:sa, wish:D, mystery:ws, boardMystery:jo, roll:aa, sameSide:Oe })` : v351 ? `
    const ${part('lt=(c,ie)=>(Array.isArray(c)?c[ie??2]:c)||0,Oe=', 'const D=(c="")=>`<i class="ot-wish-ic')}
    const ${part('Xe=[5,20],ee=()=>', ',xe=(c,ie)=>c==null?')};
    const ${part('s=c=>A.regionOfDex(c),T=()=>', ',ht=c=>!!t.CONFIG.SOLO')};
    const ${part('Et=()=>!!A.S.link;let Jt=null;', ',rt=c=>{const ie=Math.max(0,Math.ceil')};
    const ${part('it=c=>Math.round(A.tradeFee(c)/2)', ',aa=(c,ie)=>')};
    ${part('function sa(c){const ie=new Set([...A.S.mons', 'const Ia=()=>`pokecatch-trades-sp-')}
    ${part('const Pa=new Map;function ha(c){const ie=T()', 'let Yn=null;function lo()')}
    ${part('function Gt(c){et(c);const ie=A.putInMon', 'async function Ta(){const c=A.S.tradeOut')}
    ${part('const on=c=>{c?.paid>0&&(', ',ho=c=>{c.fee>0&&(')};
    ${part('async function pn(c=A.S.tradeOut)', 'let ln=!1;async function xn')}
    ({ post:bn, check:ne, settle:xo, withdraw:pn, demand:Q, available:fe, full:_e,
       fee:it, wish:E, mystery:As, boardMystery:en, roll:vt, sameSide:qe })` : v35 ? `
    const ${part('ct=(o,q)=>(Array.isArray(o)?o[q??2]:o)||0,Re=', 'const C=(o="")=>`<i class="ot-wish-ic')}
    const ${part('Ue=[5,20],B=()=>', ',Oe=(o,q)=>o==null?')};
    const ${part('n=o=>A.regionOfDex(o),F=()=>', ',Mt=o=>!!t.CONFIG.SOLO')};
    const ${part('it=()=>!!A.S.link;let zt=null;', ',et=o=>{const q=Math.max(0,Math.ceil')};
    const ${part('Ze=o=>Math.round(A.tradeFee(o)/2)', ',ea=(o,q)=>')};
    ${part('function Zt(o){const q=new Set([...A.S.mons', 'const La=()=>`pokecatch-trades-sp-')}
    ${part('const Qa=new Map;function Ba(o){const q=F()', 'let no=null;function ar()')}
    ${part('function Ia(o){nt(o);const q=A.putInMon', 'async function Ss(){const o=A.S.tradeOut')}
    ${part('const on=o=>{o?.paid>0&&(', ',po=o=>{o.fee>0&&(')};
    ${part('async function hn(o=A.S.tradeOut)', 'let pn=!1;async function Sn')}
    ({ post:En, check:se, settle:Eo, withdraw:hn, demand:re, available:le, full:Le,
       fee:Ze, wish:E, mystery:Zs, boardMystery:vn, roll:kt, sameSide:Ge })` : v342 ? `
    const ${part('rt=(n,O)=>(Array.isArray(n)?n[O??2]:n)||0,Ee=', 'const M=(n="")=>`<i class="ot-wish-ic')}
    const ${part('ze=[5,20],N=()=>', ',Pe=(n,O)=>n==null?')};
    const ${part('r=n=>$.regionOfDex(n),V=()=>', ',jt=n=>!!t.CONFIG.SOLO')};
    const ${part('st=()=>!!$.S.link;let It=null;', ',Le=n=>{const O=Math.max(0,Math.ceil')};
    const ${part('We=n=>Math.round($.tradeFee(n)/2)', ',la=(n,O)=>')};
    ${part('function Qt(n){const O=new Set([...$.S.mons', 'const Ra=()=>`pokecatch-trades-sp-')}
    ${part('const Ot=new Map;function Ke(n){const O=V()', 'let xn=null;function Hs()')}
    ${part('function ua(n){Be(n);const O=$.putInMon', 'async function ve(){const n=$.S.tradeOut')}
    ${part('const on=n=>{n?.paid>0&&(', ',Is=n=>{n.fee>0&&(')};
    ${part('async function zn(n=$.S.tradeOut)', 'let jn=!1;async function Ao')}
    ({ post:ls, check:ee, settle:fn, withdraw:zn, demand:re, available:ne, full:De,
       fee:We, wish:L, mystery:Ta, boardMystery:ba, roll:ht, sameSide:Ie })` : v341 ? `
    const ${part('l=(s,x)=>(Array.isArray(s)?s[x??2]:s)||0,it=', 'const T=(s="")=>`<i class="ot-wish-ic')}
    const ${part('me=[5,20],ze=()=>', ',re=(s,x)=>s==null?')};
    const ${part('J=s=>R.regionOfDex(s),r=()=>', ',At=s=>!!t.CONFIG.SOLO')};
    const ${part('Ot=()=>!!R.S.link;let nt=null;', ',Ie=s=>{const x=Math.max(0,Math.ceil')};
    const ${part('_t=s=>Math.round(R.tradeFee(s)/2)', ',We=(s,x)=>')};
    ${part('function pt(s){const x=new Set([...R.S.mons', 'const Qt=()=>`pokecatch-trades-sp-')}
    ${part('const xe=new Map;function Ct(s){const x=r()', 'let un=null;function kn()')}
    ${part('function zt(s){le(s);const x=R.putInMon', 'async function Na(){const s=R.S.tradeOut')}
    ${part('const Ga=s=>{s?.paid>0&&(', ',rn=s=>{s.fee>0&&(')};
    ${part('async function zn(s=R.S.tradeOut)', 'let jn=!1;async function Xn')}
    ({ post:ka, check:ft, settle:Ps, withdraw:zn, demand:D, available:G, full:he,
       fee:_t, wish:I, mystery:Sa, boardMystery:La, roll:Ee, sameSide:Fe })` : hotfix ? `
    const ${part('i=(d,Le)=>(Array.isArray(d)?d[Le??2]:d)||0,it=', 'const C=(d="")=>`<i class="ot-wish-ic')}
    const ${part('U=[5,20],be=()=>', ',X=(d,Le)=>d==null?')};
    const ${part('de=d=>S.regionOfDex(d),o=()=>', ',Dt=d=>!!t.CONFIG.SOLO')};
    const ${part('At=()=>!!S.S.link;let wt=null;', ',xe=d=>{const Le=Math.max(0,Math.ceil')};
    const ${part('Tt=d=>Math.round(S.tradeFee(d)/2)', ',Ve=(d,Le)=>')};
    ${part('function aa(d){const Le=new Set([...S.S.mons','const Ca=()=>`pokecatch-trades-sp-')}
    ${part('function Ct(d,Le){const Ut=new Set(aa(d))','let ha=null;function is()')}
    ${part('function ca(d){re(d);const Le=S.putInMon','async function Re(){const d=S.S.tradeOut')}
    ${part('const $n=d=>{d?.paid>0&&(', ',Ws=d=>{d.fee>0&&(')};
    ${part('async function wn(d=S.S.tradeOut)', 'let Ln=!1;async function Zn')}
    ({ post:xt, check:lt, settle:Aa, withdraw:wn, demand:b, available:_, full:pe,
       fee:Tt, wish:O, mystery:Ct, boardMystery:We, roll:Pe, sameSide:we })` : v332 ? `
    const ${part('i=(d,Le)=>(Array.isArray(d)?d[Le??2]:d)||0,it=', 'const C=(d="")=>`<i class="ot-wish-ic')}
    const ${part('U=[5,20],xe=()=>', ',X=(d,Le)=>d==null?')};
    const ${part('ue=d=>S.regionOfDex(d),o=()=>', ',Dt=d=>!!t.CONFIG.SOLO')};
    const ${part('At=()=>!!S.S.link;let bt=null;', ',be=d=>{const Le=Math.max(0,Math.ceil')};
    const ${part('Tt=d=>Math.round(S.tradeFee(d)/2)', ',Ve=(d,Le)=>')};
    ${part('function ta(d){const Le=new Set([...S.S.mons','const Ca=()=>`pokecatch-trades-sp-')}
    ${part('function Ct(d,Le){const Ut=new Set(ta(d))','let ha=null;function is()')}
    ${part('function ca(d){re(d);const Le=S.putInMon','async function Re(){const d=S.S.tradeOut')}
    ${part('const $n=d=>{d?.paid>0&&(', ',Ws=d=>{d.fee>0&&(')};
    ${part('async function wn(d=S.S.tradeOut)', 'let Ln=!1;async function Zn')}
    ({ post:xt, check:lt, settle:Aa, withdraw:wn, demand:b, available:_, full:pe,
       fee:Tt, wish:O, mystery:Ct, boardMystery:We, roll:Oe, sameSide:we })` : v33 ? `
    const ${part('i=(d,Ae)=>(Array.isArray(d)?d[Ae??2]:d)||0,nt=', 'const A=(d="")=>`<i class="ot-wish-ic')}
    const ${part('q=[5,20],fe=()=>', ',ae=(d,Ae)=>d==null?')};
    const ${part('pe=d=>x.regionOfDex(d),o=()=>', ',qt=d=>!!t.CONFIG.SOLO')};
    const ${part('qe=()=>!!x.S.link;let _e=null;', ',$e=d=>{const Ae=Math.max(0,Math.ceil')};
    const ${part('Ft=d=>Math.round(x.tradeFee(d)/2)', ',it=(d,Ae)=>')};
    ${part('function ea(d){const Ae=new Set([...x.S.mons','const Ta=()=>`pokecatch-trades-sp-')}
    ${part('function At(d,Ae){const Xt=new Set(ea(d))','let ga=null;function is()')}
    ${part('function da(d){J(d);const Ae=x.putInMon','async function ve(){const d=x.S.tradeOut')}
    ${part('const En=d=>{d?.paid>0&&(', ',Ys=d=>{d.fee>0&&(')};
    ${part('async function Tn(d=x.S.tradeOut)', 'let Ln=!1;async function Un')}
    ({ post:xt, check:ft, settle:Ca, withdraw:Tn, demand:O, available:F, full:re,
       fee:Ft, wish:T, mystery:At, boardMystery:We, roll:Re, sameSide:Ie })` : v32 ? `
    const ${part('i=c=>c?.shiny&&Ve.WORLD_TRADE?.SHINY_SLOW', 'function Xe(c,ie=Date.now())')};
    ${part('function Xe(c,ie=Date.now())', 'const O=(c="")=>`<i class="ot-wish-ic')}
    const ${part('z=[5,20],Y=()=>', ',A=(c,ie)=>c==null?')};
    const ${part('R=c=>E.regionOfDex(c),n=()=>', ',za=c=>E.S.seen[c]')};
    const ${part('ct=()=>!!E.S.link;let Na=null;', ',ze=c=>{const ie=Math.max(0,Math.ceil')};
    const ${part('et=c=>Math.round(E.tradeFee(c)/2)', ',rt=(c,ie)=>')};
    ${part('function je(c){const ie=new Set([...E.S.mons', 'const ba=()=>`pokecatch-trades-sp-')}
    ${part('function qa(c,ie){const s=new Set(je(c))', 'let ht=null;function ms()')}
    ${part('function Sa(c){H(c);const ie=E.putInMon', 'function St(c)')}
    ${part(v32b ? 'const As=c=>{c?.paid>0&&(' : 'const Ls=c=>{c?.paid>0&&(', ',Js=c=>{c.fee>0&&(')};
    ${part('async function hn(c=E.S.tradeOut)', 'let zn=!1;async function Ro')}
    ({ post:Wa, check:Xe, settle:Xt, withdraw:hn, demand:${v32b ? 'Se' : 'we'}, available:Q, full:Te,
       fee:et, wish:${v32b ? 'he' : 'fe'}, mystery:qa, boardMystery:fa, roll:se, sameSide:${v32b ? 'ca' : 'ra'} })` : v313 ? `
    const ${part('i=c=>c?.shiny&&Ke.WORLD_TRADE?.SHINY_SLOW', 'function Ye(c,fe=Date.now())')};
    ${part('function Ye(c,fe=Date.now())', 'const D=(c="")=>`<i class="ot-wish-ic')}
    const ${part('w=[5,20],F=()=>', ',L=(c,fe)=>c==null?')};
    const ${part('U=c=>$.regionOfDex(c),o=()=>', ',Ga=c=>$.S.seen[c]')};
    const ${part('ft=()=>!!$.S.link;let Da=null;', ',Oe=c=>{const fe=Math.max(0,Math.ceil')};
    const ${part('tt=c=>Math.round($.tradeFee(c)/2)', ',Ue=(c,fe)=>')};
    ${part('function ra(c){const fe=new Set([...$.S.mons', 'const qa=()=>`pokecatch-trades-sp-')}
    ${part('function Ea(c,fe){const s=new Set(ra(c))', 'let yt=null;function cs()')}
    ${part('function ba(c){X(c);const fe=$.putInMon', 'function St(c)')}
    ${part('const Is=c=>{c?.paid>0&&(', ',Bs=c=>{c.fee>0&&(')};
    ${part('async function vn(c=$.S.tradeOut)', 'let ro=!1;async function Ro')}
    ({ post:Za, check:Ye, settle:Wt, withdraw:vn, demand:ne, available:se, full:je,
       fee:tt, wish:Se, mystery:Ea, boardMystery:fa, roll:re, sameSide:ha })` : v311 ? `
    const ${part('r=c=>c?.shiny&&We.WORLD_TRADE?.SHINY_SLOW', 'function He(c,ve=Date.now())')};
    ${part('function He(c,ve=Date.now())', 'const D=(c="")=>`<i class="ot-wish-ic')}
    const ${part('R=[5,20],G=()=>', ',O=(c,ve)=>c==null?')};
    const ${part('W=c=>$.regionOfDex(c),i=()=>', ',Ya=c=>$.S.seen[c]')};
    const ${part('gt=()=>!!$.S.link;let ja=null;', ',je=c=>{const ve=Math.max(0,Math.ceil')};
    const ${part('Ja=c=>Math.round($.tradeFee(c)/2)', ',ze=(c,ve)=>')};
    ${part('function ra(c){const ve=new Set([...$.S.mons', 'const Oa=()=>`pokecatch-trades-sp-')}
    ${part('function Ra(c,ve){const s=new Set(ra(c))', 'let yt=null;function ns()')}
    ${part('function wa(c){X(c);const ve=$.putInMon', 'function Et(c)')}
    ${part('const As=c=>{c?.paid>0&&(', ',Ts=c=>{c.fee>0&&(')};
    ${part('async function gn(c=$.S.tradeOut)', 'let oo=!1;async function Co')}
    ({ post:Qa, check:Nt, settle:Wt, withdraw:gn, demand:ue, available:ne, full:Ne,
       fee:Ja, wish:Ee, mystery:Ra, boardMystery:ga, roll:re, sameSide:ia })` : v31 ? `
    const ${part('r=c=>c?.shiny&&We.WORLD_TRADE?.SHINY_SLOW', 'function He(c,ve=Date.now())')};
    ${part('function He(c,ve=Date.now())', 'const j=(c="")=>`<i class="ot-wish-ic')}
    const ${part('$=[5,20],G=()=>', ',O=(c,ve)=>c==null?')};
    const ${part('V=c=>C.regionOfDex(c),i=()=>', ',Ya=c=>C.S.seen[c]')};
    const ${part('gt=()=>!!C.S.link;let Da=null;', ',De=c=>{const ve=Math.max(0,Math.ceil')};
    const ${part('Ka=c=>Math.round(C.tradeFee(c)/2)', ',ze=(c,ve)=>')};
    ${part('function ia(c){const ve=new Set([...C.S.mons', 'const Oa=()=>`pokecatch-trades-sp-')}
    ${part('function qa(c,ve){const s=new Set(ia(c))', 'let vt=null;function rs()')}
    ${part('function wa(c){X(c);const ve=C.putInMon', 'function Et(c)')}
    ${part('const As=c=>{c?.paid>0&&(', ',Ls=c=>{c.fee>0&&(')};
    ${part('async function fn(c=C.S.tradeOut)', 'let no=!1;async function So')}
    ({ post:Ja, check:Ut, settle:Jt, withdraw:fn, demand:ue, available:oe, full:Ne,
       fee:Ka, wish:Ce, mystery:qa, boardMystery:ya, roll:ie, sameSide:la })` : current ? `
    const ${part('r=t=>t?.shiny&&ya.WORLD_TRADE?.SHINY_SLOW', 'function ea(t,n=Date.now())')};
    ${part('function ea(t,n=Date.now())', 'const ia=()=>Array.isArray(P.S.worldOuts)')}
    ${part('const ia=()=>Array.isArray(P.S.worldOuts)', 'const R=(t="")=>`<i class="ot-wish-ic')}
    const ${part('D=[5,20],ee=()=>', ',q=(t,n)=>t==null?')};
    const ${part('U=t=>P.regionOfDex(t),i=()=>', ',ye=t=>P.S.seen[t]')};
    const ${part('Sa=()=>!!P.S.link;let ga=null;', ',Q=t=>{const n=Math.max(0,Math.ceil')};
    const ${part('Ha=t=>Math.round(P.tradeFee(t)/2)', ',Re=(t,n)=>')};
    ${part('function z(t){const n=new Set([...P.S.mons', 'const be=()=>`pokecatch-trades-sp-')}
    ${part('function Vt(t,n){const g=new Set(z(t))', 'let Ct=null;function Wt()')}
    ${part('function Es(t){H(t);const n=P.putInMon', 'function Tt(t)')}
    ${part('const Qs=t=>{t?.paid>0&&(', ',Pn=t=>{t.fee>0&&(')};
    ${part('async function Dn(t=P.S.tradeOut)', 'let fo=!1;async function Un')}
    ({ post:Oa, check:qa, settle:Ka, withdraw:Dn, demand:pe, available:ve, full:Xe,
       fee:Ha, wish:me, mystery:Vt, boardMystery:Ue, roll:le, sameSide:Ve })` : `
    const ${part('r=t=>t?.shiny&&ya.WORLD_TRADE?.SHINY_SLOW', 'function Qe(t,n=Date.now())')};
    ${part('function Qe(t,n=Date.now())', 'const ra=()=>Array.isArray(E.S.worldOuts)')}
    ${part('const ra=()=>Array.isArray(E.S.worldOuts)', 'const q=(t="")=>`<i class="ot-wish-ic')}
    const ${part('z=[5,20],Q=()=>', ',L=(t,n)=>t==null?')};
    const ${part('F=t=>E.regionOfDex(t),i=()=>', ',ge=t=>E.S.seen[t]')};
    const ${part('va=()=>!!E.S.link;let ka=null;', ',ee=t=>{const n=Math.max(0,Math.ceil')};
    const ${part('Ha=t=>Math.round(E.tradeFee(t)/2)', ',Te=(t,n)=>')};
    ${part('function N(t){const n=new Set([...E.S.mons', 'const be=()=>`pokecatch-trades-sp-')}
    ${part('function Vt(t,n){const g=new Set(N(t))', 'let Ct=null;function Kt()')}
    ${part('function Ps(t){H(t);const n=E.putInMon', 'function Tt(t)')}
    ${part('const Js=t=>{t?.paid>0', ',Sn=t=>{t.fee>0')};
    ${part('async function Fn(t=E.S.tradeOut)', 'let lo=!1;async function Un')}
    ({ post:Ia, check:Ta, settle:Ka, withdraw:Fn, demand:pe, available:ve, full:Xe,
       fee:Ha, wish:me, mystery:Vt, boardMystery:_e, roll:ie, sameSide:ta })`);
  const day = new Script(v41 ? `
    ${part('const gt=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris"}).format(P());function $t()', ',Oe=(h,D)=>{const ae=h===666&&')};
    ({ day:Le, tier:De, caps:$t, shinyLeft:be, countShiny:Me, gotNew:et })` : v401 ? `
    ${part('const Dt=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris"}).format(P());function At()', ',Le=(h,C)=>{const se=h===666&&')};
    ({ day:Ve, tier:Ue, caps:At, shinyLeft:Me, countShiny:Oe, gotNew:at })` : v351 ? `
    ${part('const Et=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris"}).format(he());function Jt()', ',De=(q,pe)=>{const ue=q===666&&')};
    ({ day:ze, tier:It, caps:Jt, shinyLeft:qe, countShiny:rt, gotNew:At })` : v35 ? `
    ${part('const it=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris"}).format(ge());function zt()', ',De=(N,ue)=>{const pe=N===666&&')};
    ({ day:tt, tier:$t, caps:zt, shinyLeft:Ge, countShiny:et, gotNew:Ot })` : v342 ? `
    ${part('const st=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris"}).format(fe());function It()', ',Me=(T,Q)=>{const He=T===666&&')};
    ({ day:et, tier:Ne, caps:It, shinyLeft:Ie, countShiny:Le, gotNew:ct })` : v341 ? `
    ${part('const Ot=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris"}).format(new Date);function nt()', ',ut=(j,F)=>{const pe=j===666&&')};
    ({ day:Et, tier:et, caps:nt, shinyLeft:Fe, countShiny:Ie, gotNew:De })` : hotfix ? `
    ${part('const K=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris"}).format(new Date);function Te()', ',Nt=($e,we)=>{const xe=$e===666&&')};
    ({ day:Dt, tier:Xt, caps:Te, shinyLeft:ka, countShiny:At, gotNew:wt })` : v332 ? `
    ${part('const K=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris"}).format(new Date);function Te()', ',Nt=($e,we)=>{const be=$e===666&&')};
    ({ day:Dt, tier:Xt, caps:Te, shinyLeft:ka, countShiny:At, gotNew:bt })` : v33 ? `
    ${part('const L=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris"}).format(new Date);function pe()', ',ba=(qe,_e)=>{const dt=qe===666&&')};
    ({ day:o, tier:W, caps:pe, shinyLeft:Pe, countShiny:qt, gotNew:Qt })` : v32 ? `
    ${part('const L=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris"}).format(new Date);function ge()',
      v32b ? ',pe=(k,$)=>{const R=k===666&&' : ',me=(k,$)=>{const R=k===666&&')}
    ({ day:${v32b ? 'B' : 'F'}, tier:q, caps:ge, shinyLeft:${v32b ? 'fe' : 'he'}, countShiny:Z })` : v313 ? `
    ${part('const q=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris"}).format(new Date);function ce()', ',K=(m,M)=>{const U=m===666&&')}
    ({ day:I, tier:R, caps:ce, shinyLeft:Q, countShiny:j })` : v311 ? `
    ${part('const he=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris"}).format(new Date);function q()', ',A=(V,x)=>{const I=V===666&&')}
    ({ day:se, tier:M, caps:q, shinyLeft:b, countShiny:J })` : v31 ? `
    ${part('const ge=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris"}).format(new Date);function R()', ',T=(Y,M)=>{const I=Y===666&&')}
    ({ day:se, tier:S, caps:R, shinyLeft:b, countShiny:J })` : current ? `
    ${part('const xe=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris"}).format(new Date);function y()', ',T=(W,E)=>{const j=W===666&&')};
    ({ day:ne, tier:ae, caps:y, shinyLeft:L, countShiny:ie })` : `
    ${part('const xe=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris"}).format(new Date);function $()', ',R=(W,P)=>{const D=W===666')};
    ({ day:ue, tier:re, caps:$, shinyLeft:x, countShiny:te })`);

  function fixture({ delay = wt.delayMin, speed = wt.speed, roll = .5, ms = start, demand = wt.shinyDemand } = {}) {
    const state = g.Game.reset();
    const now = { ms }, events = [], returned = [], refunds = [], unspent = [];
    class Clock extends Date {
      constructor(...a) { super(...(a.length ? a : [now.ms])); }
      static now() { return now.ms; }
    }
    const game = {
      ...g.Game, S: state, save() {}, makeMon: (id, level, opt) => ({ id, level, ...opt }),
      putInMon(mon, opt) { returned.push({ mon, opt }); if (v313) return { mon }; },
      withWallet(group, fn) { fn(); }, moneyIn(amount) { refunds.push(amount); },
      unspend(amount, kind) { unspent.push([amount, kind]); }
    };
    const daily = day.runInNewContext({ ...v41 && { S: () => game, P: Clock.now }, ...v401 && { x: () => game, P: Clock.now },
      i: () => game, r: () => game, o: () => game, l: () => game, Date: Clock,
      fe: Clock.now, ge: Clock.now, he: Clock.now, t: { Clock: { sure: false } } }, { timeout: 1000 });
    const trades = { ...wt, ...daily, delayMin: delay, speed, trainerFor: () => ({ name: 'test' }) };
    const noop = () => {};
    const env = {
      E: game, a: { STORY: g.STORY, FORMS: g.FORMS, POKEDEX: g.POKEDEX, CONFIG: g.CONFIG,
        App: { refresh: noop }, Sfx: { error: noop } }, ya: g.CONFIG, Sa: 0, Le: () => trades,
      Ca: () => null, Date: Clock, Math: Object.assign(Object.create(Math), { random: () => roll }),
      mo: key => events.push(key), e: key => key, G: String, X: noop, Ke: noop, Ce: noop, Tt: () => true,
      ln: noop, So: noop, Gn: async () => true, Ms: () => false, $e: () => [], Kt: () => events.push('settle')
    };
    if (current) Object.assign(env, {
      P: game, Ma: env.Sa, Ea: env.Ca, ho: env.mo, F: env.G, on: env.ln,
      ao: env.So, Wn: env.Gn, Ss: env.Ms, qe: env.$e, Wt: env.Kt
    });
    if (v31) Object.assign(env, {
      C: game, We: g.CONFIG, La: 0, Ee: () => trades, Ia: () => null, uo: env.mo,
      B: env.G, H: noop, Ge: noop, ce: noop, Et: () => true, Sn: noop, Qn: noop,
      Xn: env.Gn, aa: env.Ms, rs: env.Kt
    });
    if (v311) Object.assign(env, {
      $: game, We: g.CONFIG, Aa: 0, Ce: () => trades, Da: () => null, uo: env.mo,
      z: env.G, _: noop, Fe: noop, ce: noop, Et: () => true, En: noop, Jn: noop,
      _n: env.Gn, Ie: env.Ms, Re: env.$e, ns: env.Kt
    });
    if (v313) Object.assign(env, {
      $: game, Ke: g.CONFIG, Ra: 0, $e: () => trades, La: () => null, go: env.mo,
      N: String, H: noop, Be: noop, oe: noop, St: () => true, En: noop, Vs: noop,
      Xn: env.Gn, Co: noop, Ie: env.Ms, Me: () => [], cs: env.Kt
    });
    if (v32) Object.assign(env, {
      E: game, Ve: g.CONFIG, ya: 0, [v32b ? 'Re' : 'qe']: () => trades, ja: () => null, Un: env.mo,
      D: String, G: noop, Be: noop, re: noop, St: () => true, [v32b ? 'Cn' : 'Rn']: noop, Hs: noop,
      [v32b ? 'Yn' : 'Vn']: env.Gn, Oo: noop, tt: env.Ms, $e: () => [], ms: env.Kt
    });
    const prompts = [];
    if (v41) Object.assign(env, {
      oe: game, a: env.a, Mt: g.CONFIG, ut: () => ({ ...trades, shinyDemand: demand }), qt: () => null, ma: 0,
      K: { shiny: false }, oa: env.mo, te: String, ft: noop, $: noop, ne: noop, Zs: noop, Ca: noop, Qa: () => false,
      Et: noop, yn: async prompt => { prompts.push(prompt); return true; }, ae: () => [], Vn: env.Kt, P: Clock.now,
      Z: String, e: (key, values) => key.replace('{n}', values?.n)
    });
    else if (v401) Object.assign(env, {
      ie: game, t: env.a, kt: g.CONFIG, it: () => ({ ...trades, shinyDemand: demand }), Ht: () => null, ma: 0,
      F: { shiny: false }, Bn: env.mo, Q: String, pt: noop, O: noop, ae: noop, er: noop, Aa: noop, Za: () => false,
      Ma: noop, yn: async prompt => { prompts.push(prompt); return true; }, se: () => [], or: env.Kt, P: Clock.now,
      _: String, e: (key, values) => key.replace('{n}', values?.n)
    });
    else if (v35) Object.assign(env, {
      A: game, t: env.a, [v351 ? 'xt' : 'bt']: g.CONFIG, [v351 ? 'We' : 'Xe']: () => ({ ...trades, shinyDemand: demand }),
      [v351 ? 'Nt' : 'qt']: () => null, [v351 ? 'oa' : 'sa']: 0, [v351 ? 'U' : 'Y']: { shiny: false },
      [v351 ? 'Eo' : 'Co']: env.mo, [v351 ? 'F' : 'z']: String, [v351 ? 'Ue' : 'Be']: noop, [v351 ? 'z' : 'G']: noop,
      we: noop, [v351 ? 'wn' : 'Rn']: noop, be: noop, [v351 ? 'ba' : 'va']: () => false, [v351 ? 'dr' : 'Uo']: noop,
      J: async prompt => { prompts.push(prompt); return true; }, [v351 ? 'pe' : 'ue']: () => [],
      [v351 ? 'lo' : 'ar']: env.Kt, [v351 ? 'he' : 'ge']: Clock.now, V: String, e: (key, values) => key.replace('{n}', values?.n)
    });
    else if (v342) Object.assign(env, {
      $: game, t: env.a, dt: g.CONFIG, zt: () => ({ ...trades, shinyDemand: demand }), Rt: () => null,
      xa: 0, A: { shiny: false }, Kn: env.mo, F: String, _e: noop, z: noop, pe: noop, Ua: noop,
      uo: noop, Ja: () => false, ar: noop, gt: async prompt => { prompts.push(prompt); return true; },
      Q: () => [], Hs: env.Kt, fe: Clock.now, B: String, e: (key, values) => key.replace('{n}', values?.n)
    });
    else if (v341) Object.assign(env, {
      R: game, t: env.a, lt: g.CONFIG, jt: () => ({ ...trades, shinyDemand: demand }), $t: () => null,
      Xt: 0, S: { shiny: false }, qo: env.mo, N: String, Be: noop, _: noop, Oe: noop, In: noop,
      an: noop, wa: () => false, Qo: noop, wt: env.Gn, F: () => [], kn: env.Kt
    });
    else if (v332) Object.assign(env, {
      S: game, t: env.a, dt: g.CONFIG, zt: () => ({ ...trades, shinyDemand: demand }), Ot: () => null,
      [hotfix ? 'ta' : 'Qt']: 0, H: { shiny: false }, Ro: env.mo, N: String, Fe: noop, [hotfix ? 'F' : 'q']: noop, ge: noop, Ms: noop,
      hn: noop, ns: () => false, No: noop, pn: env.Gn, W: () => [], is: env.Kt
    });
    else if (v33) Object.assign(env, {
      x: game, t: env.a, Qe: g.CONFIG, zt: () => ({ ...trades, shinyDemand: demand }), Lt: () => null,
      ta: 0, Y: { shiny: false }, Fo: env.mo, D: String, je: noop, _: noop, Oe: noop, Os: noop,
      gn: noop, Ga: env.Ms, Ao: noop, fn: env.Gn, K: () => [], is: env.Kt
    });
    const api = player.runInNewContext(env, { timeout: 1000 });
    function post(want = 4, shiny = true, id = 1) {
      const mon = { id, uid: 101, level: 30, shiny, reg: 'kanto' };
      const offer = { mon, want, slot: 2, reg: mon.reg, paid: api.fee(mon) };
      (state.worldOuts ||= []).push(offer);
      api.post(offer);
      return offer;
    }
    return { ...api, ...daily, post, state, game, now, events, returned, refunds, unspent, prompts,
      tab: v41 ? env.K : v401 ? env.F : v351 ? env.U : v35 ? env.Y : v342 ? env.A : v341 ? env.S : v332 ? env.H : env.Y };
  }

  if (!v33) test('原版需求只看浮动前的基础分钟数；玩家报价不再按图鉴比例插值', () => {
    const rules = g.CONFIG.WORLD_TRADE;
    assert.equal(rules.SHINY_ASK, undefined);
    assert.equal(rules.SHINY_MIN, 3);
    assert.equal(rules.SHINY_LIFE, 180);
    assert.throws(() => shinyPlayerEstimate({ shinyAsk: rules.SHINY_ASK }, {}), /构建/);
    assert.throws(() => shinySystemRate({ shinyAccept: rules.SHINY_ACCEPT }, 1, 2), /构建/);
    for (const [base, rank] of [[null, 0], [1, 3], [5, 3], [5.001, 2], [20, 2], [20.001, 1], [60, 1]]) {
      const f = fixture({ delay: () => base });
      const t = f.post();
      assert.equal(t.dem, rank);
      assert.equal(t.tx, [0, 20, 8, 3][rank]);
      assert.equal(t.tf, firstRate[rank]);
      assert.equal(t.tp, floorRate[rank]);
      assert.equal(t.tt, [180, 180, 90, 30][rank]);
      assert.equal(t.sure, rank === 3);
      assert.equal(t.t0, base === null ? 0 : 3 * base);
      assert.equal(t.expires - t.at, 180 * minute);
      assert.equal(t.ask, undefined);
    }
  });

  test('普通挂单只浮动一次；达到 60 分钟即无接单时间', () => {
    for (const roll of [0, .5, .999]) {
      const f = fixture({ delay: () => 60, roll });
      const t = f.post(2, false);
      assert.equal(t.expires, start + 60 * minute);
      assert.equal(t.ready, roll === 0 ? start + 48 * minute : 0);
      assert.equal(t.tx, undefined);
      assert.equal(t.paid, 225000);
    }
  });

  test('原版跨小时按每段起点计速；首次浮动，后续间隔固定，需求高按本版时限保底', () => {
    const seen = [];
    const f = fixture({ delay: () => 5, roll: 0, speed: at => { seen.push(at); return wt.speed(at); } });
    const t = f.post();
    assert.equal(t.t0, v33 ? 48 : 12);
    assert.equal(wt.speed(start), 2.5);
    t.tf = t.tp = 0;
    f.check(t, t.expires);
    assert.equal(seen[0], start);
    assert.equal(seen[1], start + (v33 ? 19.2 : 4.8) * minute);
    assert.equal(seen[2], seen[1] + (v33 ? 12 : 3) * minute / wt.speed(seen[1]));
    assert.equal(t.ready, start + (v33 ? 120 : 30) * minute);
    assert.equal(t.no, false);
  });

  test('原版第 175 分钟仍可判定，超过后只等到期；高需求首次超限也保底', () => {
    for (const [base, speed, ready] of [[175 / 3, 1, 175], [59, 1, 0], [5, .4, v33 ? 120 : 30]]) {
      const f = fixture({ delay: () => base, speed: () => speed, demand: () => base === 5 ? 3 : 1 });
      const t = f.post();
      t.tp = t.tf = 1;
      f.check(t, t.expires);
      assert.equal(t.ready, ready ? start + ready * minute : 0);
      assert.equal(t.no, !ready);
    }
  });

  test('巴黎午夜前预留同档额度；跨日旧单不扣新额度，即使新额度已用完也能成交', async () => {
    for (const iso of ['2026-12-19T22:59:00Z', '2026-06-19T21:59:00Z']) {
      const f = fixture({ ms: Date.parse(iso) });
      const t = f.post();
      assert.equal(f.available(1), 0);
      assert.equal(f.available(10), 2);
      assert.equal(f.shinyLeft(1), 1);
      f.now.ms += minute;
      assert.notEqual(t.day, f.day().d);
      assert.equal(f.available(1), 1);
      f.countShiny(1);
      f.now.ms = t.expires + minute;
      await f.settle(t);
      assert.deepEqual(f.events, ['world-done']);
      assert.equal(f.day().ns[2], 1);
      assert.equal(f.returned[0].mon.id, 4);
      assert.equal(f.returned[0].opt.traded, true);
      assert.deepEqual(f.refunds, []);
    }
  });

  test('同日成交只扣一次；无需求、未命中、目标失效和超额退费，主动撤回不退费', async () => {
    for (const [reason, event, refund, cost] of [
      ['done', 'world-done', false, 1], ['none', 'world-back', true, 0], ['miss', 'world-back', true, 0],
      ['invalid', 'world-none', true, 0], ['cap', 'world-cap', true, 0], ['withdraw', 'world-withdraw', false, 0]
    ]) {
      const f = fixture({ delay: () => reason === 'none' ? null : reason === 'miss' ? 60 : 4, speed: () => 1,
        demand: () => reason === 'none' ? 0 : reason === 'miss' ? 1 : 3 });
      const t = f.post();
      assert.equal(t.paid, 1125000);
      if (reason === 'cap') f.countShiny(1);
      if (reason === 'invalid') t.want = -1;
      const left = f.shinyLeft(1);
      if (reason === 'withdraw') {
        await f.withdraw(t);
        if (v342) {
          assert.equal(f.prompts.length, 1);
          assert.ok(f.prompts[0].warn.includes(t.paid + ' ₽'));
        }
      } else {
        if (reason === 'miss' || reason === 'none') {
          f.now.ms = t.expires - 1;
          await f.settle(t);
          assert.deepEqual(f.events, []);
          assert.equal(f.available(1), 0);
        }
        f.now.ms = t.expires;
        await f.settle(t);
      }
      assert.deepEqual(f.events, [event], reason);
      assert.equal(f.available(1), left - cost);
      assert.equal(f.returned[0].mon.id, cost ? 4 : 1);
      if (!cost) assert.equal(f.returned[0].mon, t.mon);
      assert.deepEqual(f.refunds, refund ? [1125000] : []);
      assert.deepEqual(f.unspent, refund ? [[1125000, 'trade']] : []);
    }
  });

  if (v342) test('神秘需求显示与单次概率分开，只有高需求且仍有候选才在 175 分钟兜底', () => {
    const mon = { id: 25, shiny: true, level: 100 };
    const pools = [[10, 23, 32], [13, 23, 32], [13, 16, 32], [13, 16, 19]];
    const { SHINY_MYST: { P }, SHINY_SURE } = g.CONFIG.WORLD_TRADE;
    for (const [index, pool] of pools.entries()) {
      const pop = wt.mystPop(mon, [25, ...pool]), demand = wt.mystDemand(mon, pool);
      assert.equal(pop, index / 3);
      assert.equal(demand, (v35 ? [2, 2, 3, 3] : [1, 2, 3, 3])[index]);
      near(P[0] + P[1] * pop, [.02, .056, .092, .128][index]);
      for (const available of [pool, []]) {
        // Resume just before expiry with the next scheduled check past the cutoff.
        const end = start + 175 * minute;
        const offer = { id: 'last-check', mon, myst: true, at: start, expires: end + 5 * minute,
          pop, sure: !!SHINY_SURE[demand], mk: 20, mt: end - 1 };
        wt.mystTick(offer, end - 1, () => available);
        assert.equal(offer.ready, undefined);
        wt.mystTick(offer, end, () => available);
        const succeeds = index >= 2 && available.length > 0;
        assert.equal(offer.ready, succeeds ? end : undefined);
        assert.equal(offer.no, !succeeds);
        if (succeeds) assert.ok(pool.includes(offer.anyId));
      }
    }
  });

  if (v341) test('神秘挂单在命中后选目标，持有冲突重选，入库失败原路退回', async () => {
    for (const fail of [false, true]) {
      const f = fixture();
      const t = f.post(0);
      assert.equal(t.myst, true);
      assert.equal(t.anyId, undefined);
      assert.equal(t.expires - t.at, 180 * minute);
      f.check(t, t.expires);
      assert.ok(t.ready > t.at && t.ready <= t.expires - 5 * minute);
      const initial = t.anyId;
      assert.ok(initial && initial !== t.mon.id);
      f.state.mons.push({ id: initial, shiny: true });
      const put = f.game.putInMon;
      if (fail) f.game.putInMon = (mon, opt) => opt.traded ? null : put(mon, opt);
      f.now.ms = t.ready;
      await f.settle(t);
      assert.notEqual(t.anyId, initial);
      assert.deepEqual(f.events, fail ? ['world-done', 'world-fail'] : ['world-done']);
      assert.equal(f.returned[0].mon.id, fail ? 1 : t.anyId);
      assert.equal(f.available(1), fail ? 1 : 0);
      assert.deepEqual(f.refunds, fail ? [1125000] : []);
      assert.deepEqual(f.unspent, fail ? [[1125000, 'trade']] : []);
    }
  });
  else if (v313) test('神秘挂单到点才重选，保留原判定和到期时间，失败退还原个体和费用', async () => {
    for (const fail of [false, true]) {
      const f = fixture({ delay: () => 4 });
      f.state.dex = { 4: { n: 1 }, 7: { n: 1 } };
      const t = f.post(0), initial = t.anyId;
      assert.ok([4, 7].includes(initial));
      const { at, expires, dem, tf } = t;
      f.state.mons.push({ id: initial, shiny: true });
      await f.settle(t);
      assert.equal(t.anyId, initial);
      if (fail) {
        const put = f.game.putInMon;
        f.game.putInMon = (mon, opt) => opt.traded ? null : put(mon, opt);
      }
      f.now.ms = expires;
      await f.settle(t);
      assert.equal(t.anyId, initial === 4 ? 7 : 4);
      assert.deepEqual([t.at, t.expires, t.dem, t.tf], [at, expires, dem, tf]);
      assert.deepEqual(f.events, fail ? ['world-done', 'world-fail'] : ['world-done']);
      assert.equal(f.returned[0].mon.id, fail ? 1 : t.anyId);
      assert.equal(f.available(1), fail ? 1 : 0);
      assert.deepEqual(f.refunds, fail ? [1125000] : []);
      assert.deepEqual(f.unspent, fail ? [[1125000, 'trade']] : []);
    }
  });

  test('原版按颜色分别保留 5 个愿望，形态独立；按构建核普通登记限制', () => {
    const f = fixture();
    for (const shiny of [false, true]) {
      for (const id of [1, 2, 3, 666, 66601]) assert.equal(f.wish(id, shiny), true);
      assert.equal(f.wish(4, shiny), false);
    }
    assert.equal(f.state.tradeWish.length, 10);
    assert.equal(f.wish(66601, true), true);
    assert.equal(f.state.tradeWish.length, 9);
    assert.ok(f.state.tradeWish.some(t => t.id === 666 && t.shiny));
    if (!v341) {
      f.state.dex[666] = { n: 1 };
      assert.equal(f.game.normalCaught(66601), true);
      delete f.state.dex[666];
      f.state.dex[66601] = { n: 1 };
      assert.equal(f.game.normalCaught(666), false);
    }
    assert.equal(f.game.questTrade(132, true), false);
    assert.equal(f.game.shinyTradeOk(3), true);
    const mon = { id: 1, level: 30, shiny: true };
    const board = { tier: 2, id: 'test', reg: 'kanto' };
    f.state.dex = {};
    const fresh = f.boardMystery(board, mon);
    if (v341) assert.ok(fresh.shiny && fresh.id !== mon.id);
    else assert.equal(fresh, null);
    assert.ok(f.mystery(mon, 'test'));
    f.state.dex[4] = { n: 1 };
    assert.equal(f.boardMystery(board, mon).id, v341 ? fresh.id : 4);
    f.state.link = { from: 'kanto', to: 'johto', side: 'from' };
    f.game.onSideWild = id => id === 1;
    assert.equal(f.sameSide(1, 4), false);
    assert.equal(f.boardMystery({ ...board, reg: 'johto' }, mon), null);
  });

  test('原版日限、三张挂单上限、旧单拒绝及退费', async () => {
    const f = fixture();
    assert.deepEqual([...f.caps()], [2, 2, 1]);
    f.state.adv = {};
    f.state.adv.badges = ['Maître Johto', 'Maître Sinnoh', 'Maître Kalos'];
    assert.deepEqual([...f.caps()], [5, 2, 1]);
    const t = f.post();
    if (v332) {
      const three = fixture();
      three.tab.shiny = true;
      for (const [give, want] of [[1, 4], [10, 25], [11, 12]]) {
        assert.equal(three.full(), false);
        assert.ok(three.available(give) > 0);
        three.post(want, true, give);
      }
      assert.equal(three.full(), true);
      assert.equal(three.available(1), 0);
    } else if (v33) {
      f.tab.shiny = true;
      assert.equal(f.full(), true);
      f.tab.shiny = false;
    }
    f.post(2, false);
    assert.equal(f.full(), false);
    f.post(2, false);
    assert.equal(f.full(), true);
    // A pre-market offer with an ask/roll can be rejected at ready, but is
    // returned only at expiry. A freshly posted market offer has neither.
    Object.assign(t, { ask: .1, roll: .99, ready: start + minute, tx: 0 });
    f.now.ms = t.ready;
    await f.settle(t);
    assert.equal(t.no, true);
    assert.deepEqual(f.events, []);
    f.now.ms = t.expires;
    await f.settle(t);
    assert.deepEqual(f.events, ['world-back']);
    assert.deepEqual(f.refunds, [1125000]);
    assert.equal(f.shinyLeft(1), 1);
  });

  // The original generator is evaluated with controlled RNG draws. No hourly
  // seed implementation is copied; mood comes from the isolated engine.
  const generator = new Script(v41 ? `
    ${part('const wt=(h,D)=>{const ae=new Float64Array(h.length)', 'function K(h){const D=n().SHINY_MOOD')}
    ${part('function Re(h,D,ae,ue,xe){const Je=S(),ot=n()', 'function V(h,D,ae){const{batches:ue}')}
    const pool=Qe(['kanto'],()=>true,'all');
    ({pool, data:$e(pool), keep:ne, make:Re(time,pool,mine,()=>.5,out)})` : v401 ? `
    ${part('const gt=(h,C)=>{const se=new Float64Array(h.length)', 'function F(h){const C=s().SHINY_MOOD')}
    ${part('function xe(h,C,se,oe,Pe){const tt=x(),ct=s()', 'function q(h,C,se){const{batches:oe}')}
    const pool=Be(['kanto'],()=>true,'all');
    ({pool, data:$e(pool), keep:ae, make:xe(time,pool,mine,()=>.5,out)})` : v351 ? `
    ${part('const me=(q,pe)=>{const ue=new Float64Array(q.length)', 'function m(q){const pe=a().SHINY_MOOD')}
    ${part('function j(q,pe,ue,ye,Ce){const qt=r(),Ge=a()', 'function b(q,pe,ue){const{batches:ye}')}
    const pool=Q(['kanto'],()=>true,'all');
    ({pool, data:ke(pool), keep:X, make:j(time,pool,mine,()=>.5,out)})` : v35 ? `
    ${part('const ke=(N,ue)=>{const pe=new Float64Array(N.length)', 'function f(N){const ue=a().SHINY_MOOD')}
    ${part('function j(N,ue,pe,he,Ie){const Nt=i(),Ne=a()', 'function b(N,ue,pe){const{batches:he}')}
    const pool=re(['kanto'],()=>true,'all');
    ({pool, data:ve(pool), keep:W, make:j(time,pool,mine,()=>.5,out)})` : v342 ? `
    ${part('const ce=(T,Q)=>{const He=new Float64Array(T.length)', 'function b(T){const Q=a().SHINY_MOOD')}
    ${part('function J(T,Q,He,Re,Ze){const Dt=i(),Fe=a()', 'function E(T,Q,He){const{batches:Re}')}
    const pool=re(['kanto'],()=>true,'all');
    ({pool, data:q(pool), keep:Y, make:J(time,pool,mine,()=>.5,out)})` : v341 ? `
    ${part('const se=(j,F)=>{const pe=new Float64Array(j.length)', 'function Y(j){const F=a().SHINY_MOOD')}
    ${part('function z(j,F,pe,_e,Le){const at=i(),Lt=a()', 'function ee(j,F,pe){const{batches:_e}')}
    const pool=D(['kanto'],()=>true,'all');
    ({pool, data:V(pool), keep:ge, make:z(time,pool,mine,()=>.5,out)})` : hotfix ? `
    ${part('const O=($e,we)=>{const xe=new Float64Array($e.length)', 'function X($e){const we=a().SHINY_MOOD')}
    ${part('function q($e,we,xe,ve,Xe){const me=r(),W=a()', 'function H($e,we,xe){const{batches:ve}')}
    const pool=ce(['kanto'],()=>true,'all');
    ({pool, data:b(pool), keep:be, make:q(time,pool,mine,()=>.5,out)})` : v332 ? `
    ${part('const O=($e,we)=>{const be=new Float64Array($e.length)', 'function X($e){const we=a().SHINY_MOOD')}
    ${part('function F($e,we,be,ve,Ye){const me=r(),W=a()', 'function H($e,we,be){const{batches:ve}')}
    const pool=ce(['kanto'],()=>true,'all');
    ({pool, data:b(pool), keep:xe, make:F(time,pool,mine,()=>.5,out)})` : v33 ? `
    ${part('const et=(qe,_e)=>{const dt=new Float64Array(qe.length)', 'function q(qe){const _e=a().SHINY_MOOD')}
    ${part('function ae(qe,_e,dt,Fe,Ie){const $e=r(),Te=a()', 'function Oe(qe,_e,dt){const{batches:Fe}')}
    const pool=A(['kanto'],()=>true,'all');
    ({pool, data:b(pool), keep:he, make:ae(time,pool,mine,()=>.5,out)})` : v32 ? `
    ${part('const sa=(k,$)=>{const R=new Float64Array(k.length)',
      v32b ? 'function he(k){const $=t().SHINY_MOOD' : 'function fe(k){const $=t().SHINY_MOOD')}
    ${part(v32b ? 'function T(k,$,R,n,I){const ae=r(),be=t()' : 'function T(k,$,R,n,I){const ae=r(),Pe=t()', 'function f(k,$,R){const{batches:n}')}
    const pool=Q(['kanto'],()=>true,'all');
    ({pool, data:ee(pool), keep:Ie, make:T(time,pool,mine,()=>.5,out)})` : v313 ? `
    ${part('const Ne=(m,M)=>{const U=new Float64Array(m.length)', 'function Se(m){const M=t().SHINY_MOOD')}
    ${part('function A(m,M,U,o,Re){const Ge=r(),De=t()', 'function h(m,M,U){const{batches:o}')}
    const pool=se(['kanto'],()=>true,'all');
    ({pool, data:ie(pool), keep:ke, make:A(time,pool,mine,()=>.5,out)})` : v311 ? `
    ${part('const Be=(V,x)=>{const I=new Float64Array(V.length)', 'function ie(V){const x=t().SHINY_MOOD')}
    ${part('function P(V,x,I,W,i){const Ae=o(),Xe=t()', 'function L(V,x,I){const{batches:W}')}
    const pool=ne(['kanto'],()=>true,'all');
    ({pool, data:ge(pool), make:P(time,pool,mine,()=>.5,out)})` : v31 ? `
    ${part('const Be=(Y,M)=>{const I=new Float64Array(Y.length)', 'function re(Y){const M=t().SHINY_MOOD')}
    ${part('function P(Y,M,I,V,i){const Oe=o(),Xe=t()', 'function L(Y,M,I){const{batches:V}')}
    const pool=oe(['kanto'],()=>true,'all');
    ({pool, data:me(pool), make:P(time,pool,mine,()=>.5,out)})` : current ? `
    ${part('const Be=(W,E)=>{const j=new Float64Array(W.length)', 'function te(W){const E=s().SHINY_MOOD')}
    ${part('function A(W,E,j,U,i){const Ie=l(),De=s()', 'function v(W,E,j){const{batches:U}')}
    const pool=ve(['kanto'],()=>true,'all');
    ({pool, data:Se(pool), make:A(time,pool,mine,()=>.5,out)})` : `
    ${part('const Fe=(W,P)=>{const D=new Float64Array(W.length)', 'function ae(W){const P=s().SHINY_MOOD')}
    ${part('function O(W,P,D,F,i){const Ae=l(),De=s()', 'function w(W,P,D){const{batches:F}')}
    const pool=ve(['kanto'],()=>true,'all');
    ({pool, data:Me(pool), make:O(time,pool,mine,()=>.5,out)})`);

  function board({ first = 0, second = 0, registered = [1, 2, 3], normal = [1, 2, 3, 4, 5], mine = [4], extra = false, wish = false, any = false, newRoll = 0, mystery = false } = {}) {
    const out = [];
    const game = { S: {}, DEX: { 1: {}, 2: {}, 3: {}, 4: {}, 5: {} }, regionOfDex: () => 'kanto', tierIndex: () => 2,
      shinyGot: id => registered.includes(id), normalCaught: id => normal.includes(id), shinyTradeOk: () => true };
    const config = { ...g.CONFIG.WORLD_TRADE, BOARD_SHINY: 1 };
    const api = generator.runInNewContext({
      a: {}, l: () => game, s: () => config, V: id => id, X: id => id, [current ? 'le' : 'ie']: () => 1, [current ? 'Nn' : 'zn']: Date, pe: mine,
      [current ? 'te' : 'ae']: m => wt.mood(m * minute), time: start / minute, mine, out, [current ? 'ce' : 'le']: () => ({}), b: key => key,
      ya: drawsFor,
      ...v41 && { a: {}, S: () => game, n: () => config, Z: id => id, $: id => id, zt: id => id, q: () => 1, Ue: () => false,
        Eo: Date, Se: mine, K: i => wt.mood(i * minute), fe: () => ({}), Gt: key => key, qe: drawsFor },
      ...v401 && { t: {}, x: () => game, s: () => config, _: id => id, O: id => id, Jt: id => id, D: () => 1, De: () => false,
        Uo: Date, ye: mine, F: i => wt.mood(i * minute), ce: () => ({}), Ct: key => key, He: drawsFor },
      ...v351 && { t: {}, r: () => game, a: () => config, V: id => id, z: id => id, lt: id => id, L: () => false,
        E: () => 1, zn: Date, T: mine, m: i => wt.mood(i * minute), Z: () => ({}), _e: key => key, ge: drawsFor },
      ...v35 && !v351 && !v401 && !v41 && { t: {}, i: () => game, a: () => config, V: id => id, G: id => id, ct: id => id, D: () => false,
        E: () => 1, Ln: Date, F: mine, f: m => wt.mood(m * minute), ae: () => ({}), Le: key => key, ye: drawsFor },
      ...v342 && !v35 && { t: {}, i: () => game, a: () => config, B: id => id, z: id => id, rt: id => id, h: () => false,
        L: () => 1, In: Date, V: mine, b: m => wt.mood(m * minute), te: () => ({}), De: key => key, ge: drawsFor },
      ...v341 && !v342 && { t: {}, i: () => game, a: () => config, U: id => id, _: id => id, l: id => id, h: () => false,
        I: () => 1, Ln: Date, r: mine, Y: m => wt.mood(m * minute), g: () => ({}), he: key => key, Ge: drawsFor },
      ...v332 && !v341 && { t: {}, r: () => game, a: () => config, j: id => id, [hotfix ? 'F' : 'q']: id => id, i: id => id, m: () => false,
        re: () => 1, qn: Date, fe: mine, X: m => wt.mood(m * minute), J: () => ({}), lt: key => key, [hotfix ? 'Pe' : 'Oe']: drawsFor },
      ...v33 && !v332 && { t: {}, r: () => game, a: () => config, B: id => id, _: id => id, zt: id => id, g: () => false,
        Ge: () => 1, _n: Date, S: mine, q: m => wt.mood(m * minute), J: () => ({}), Se: key => key, nt: drawsFor },
      ...v313 && !v33 && { r: () => game, t: () => config, Y: id => id, H: id => id, re: () => 1,
        jn: Date, L: mine, Se: m => wt.mood(m * minute), le: () => ({}), y: key => key, Ke: drawsFor },
      ...v32 && { G: id => id, A: mine, [v32b ? 'he' : 'fe']: m => wt.mood(m * minute), se: () => 1,
        ne: () => ({}), g: key => key, Ve: drawsFor },
      ...v311 && { o: () => game, t: () => config, _: id => id, K: id => id, re: () => 1,
        An: Date, ue: mine, ie: m => wt.mood(m * minute), le: () => ({}), y: key => key, We: drawsFor },
      ...v31 && { o: () => game, t: () => config, H: id => id, K: id => id, ie: () => 1,
        Ln: Date, ue: mine, re: m => wt.mood(m * minute), le: () => ({}), g: key => key, We: drawsFor }
    }, { timeout: 1000 });
    function drawsFor(key) {
      const draws = key.startsWith('sacc:') ? [first, second] : key.startsWith('new:') ? [newRoll] :
        key.startsWith('myst:') && mystery || key.startsWith('any:') && any ? [0] : [];
      return () => draws.shift() ?? .5;
    }
    api.make(0, 5, wish ? { id: 5, shiny: true } : undefined, extra);
    return { ...api, offer: out[0] };
  }

  test('原版系统报价按本侧同档登记率计算，重复分支只在首次未命中后生效', () => {
    const wtConfig = g.CONFIG.WORLD_TRADE;
    assert.equal(wtConfig.BOARD_SHINY, .2);
    const mood = wt.mood(start);
    assert.equal(mood, 3);
    const limits = shinyBoardThresholds({ registered: 3, total: 5, mood, eligibleDuplicates: 3 });
    near(limits.primary, .18);
    near(limits.duplicate, .24);
    near(board().data.shinyAcc[2] * mood, limits.primary);
    near(board({ registered: [] }).data.shinyAcc[2] * mood, .045);
    assert.equal(board({ first: .17 }).offer.give_id, 5);
    if (v341) {
      assert.ok([1, 2, 3].includes(board({ extra: true, newRoll: 0 }).offer.give_id));
      assert.equal(board({ normal: [], newRoll: 0 }).offer.give_id, 5);
    }
    const dup = board({ first: .19, second: .23 }).offer;
    assert.ok([1, 2, 3].includes(dup.give_id));
    assert.equal(dup.want_id, 4);
    // .341 samples the missing-species branch from the full weighted pool first.
    const missing = board({ first: .19, second: .25 }).offer;
    if (v341) assert.deepEqual([missing.give_id, missing.want_id], [5, 4]);
    else assert.equal(missing, undefined);
    assert.equal(board({ first: .19, second: .23, wish: true }).offer.give_id, 5);
    for (const opt of [{ formSwap: true }, { wish: true }, { eligibleDuplicates: 1 }]) {
      assert.equal(shinyBoardThresholds({ registered: 3, total: 5, mood, eligibleDuplicates: 3, ...opt }).duplicate, 0);
    }
    const any = board({ any: true, mine: [1, 2] }).offer;
    assert.equal(any.want_id, 0);
    assert.equal(any.min, 2);
    const normal = board({ mine: [1, 4] });
    assert.equal(normal.offer.want_id, 4);
    assert.equal(normal.pool.online(5), 14);
    assert.equal(normal.pool.online(3), 5);
    assert.equal(normal.pool.online(1), 10);
    assert.equal(wtConfig.NORMAL_BAND, 1.8);
    assert.equal(wtConfig.SHINY_BAND, 1.8);
    assert.throws(() => shinyBoardThresholds({ registered: 2, total: 1, mood, eligibleDuplicates: 0 }), RangeError);
  });

  if (v313) test('系统按本版新异色保留参数重选，可能取消神秘，愿望与主判定分开', () => {
    const { keep, data } = board();
    for (const [ratio, expected] of v33 ? [[0,keepRate], [.5,keepRate], [1,keepRate]] : [[0, 1], [.15, 1], [.225, .725], [.3, .45], [.4, .34], [.5, .23],
      [.6, .195], [.7, .16], [.8, .195], [.9, .23], [1, .23]]) near(keep(ratio), expected);
    near(data.newKeep[2], v33 ? keepRate : .195);
    for (const mystery of [false, true]) {
      assert.equal(board({ mystery, newRoll: data.newKeep[2] - .001 }).offer.give_id, mystery ? 0 : 5);
      const duplicate = board({ mystery, newRoll: data.newKeep[2] }).offer;
      assert.ok([1, 2, 3].includes(duplicate.give_id));
      assert.equal(duplicate.rep, undefined);
    }
    assert.equal(board({ wish: true, newRoll: .99 }).offer.give_id, 5);
    assert.equal(board({ registered: [1], newRoll: .99 }).offer.give_id, v33 ? 1 : 5);
    assert.equal(board({ normal: [1, 5], newRoll: .99 }).offer.give_id, v341 ? board({ newRoll: .99 }).offer.give_id : v33 ? 1 : 5);
    if (v33) assert.equal(board({ registered: [], newRoll: .99 }).offer, undefined);
  });

  test('原版异色重复按家族容量处理；交易进化先于重复判定', () => {
    for (const [id, kept] of [[1, 4], [3, 1], [25, 3]]) {
      const state = g.Game.reset();
      for (let i = 0; i <= kept; i++) {
        const item = g.Game.putInMon({ id, shiny: true }, { traded: true, level: 30, reg: 'kanto' });
        assert.equal(!!item.duplicate, i === kept);
      }
      assert.equal(state.mons.length, kept);
    }
    g.Game.reset();
    const result = g.Game.putInMon({ id: 64, shiny: true }, { traded: true, level: 30, reg: 'kanto' });
    assert.equal(result.mon.id, 65);
    assert.equal(result.evolved.from, 64);
  });

  test('原版玩家热度、价值及需求样例：不同等级取相同档，个体值影响等待', () => {
    const f = fixture();
    assert.equal(g.WORLD_POP[1], 2.01);
    near(wt.score(1), 2.087553138389535);
    const pairs = v332 ? [[1, 0, 2], [3, 1, 2], [7, 2], [4, 3]]
      : v33 ? [[704, 0], [653, 1], [7, 2], [4, 3]] : [[3, 0], [2, 1], [5, 2], [4, 3]];
    for (const [target, rank, id = 1] of pairs) {
      for (const level of [1, 30, 100]) {
        const mon = { id, shiny: true, level };
        assert.equal(wt.tier(target), wt.tier(id));
        assert.equal(f.demand(mon, target), rank);
      }
    }
    const wait = iv => wt.delayMin({ id: 1, level: 30, ivs: { hp: iv } }, 2);
    assert.ok(wait(31) < wait(0));
  });

  test('原版判定按序号衰减，目标时刻仍用原值，超过目标后按四分之一计算', () => {
    const f = fixture({ delay: () => 10, speed: () => 1, demand: () => 2 });
    const first = firstRate[2], floor = floorRate[2];
    for (const [n, expected] of [[0, first], [1, first * .82], [5, first * .82 ** 5], [14, floor]]) {
      const t = f.post(5);
      // Select an ID whose first n draws miss and whose next draw hits.
      let found = false;
      for (let k = 0; k < 20000; k++) {
        t.id = 'world-' + (start + k);
        const roll = i => f.roll(t.id + ':' + i);
        if (roll(n) >= expected || Array.from({ length: n }, (_, i) => i).some(i => roll(i) < Math.max(floor, first * .82 ** i))) continue;
        found = true;
        break;
      }
      assert.ok(found);
      const at = t.at + (30 + 8 * n) * minute;
      t.tt = 30 + 8 * n;
      f.check(t, at);
      assert.equal(t.ready, at);
      const late = { ...t, ready: 0, no: undefined, tt: t.tt - 1 };
      f.check(late, at);
      assert.equal(late.ready, f.roll(t.id + ':' + n) < expected * .25 ? at : 0);
    }
  });

  if (!v332) test('历史快照与原版挂单逐单对照，覆盖四档、浮动和跨小时', async () => {
    const data = marketSnapshot(ref.build);
    const { getTradeMarket, getTradeDemand } = await import('../shared/trade-market.mjs');
    // Through .32 the original used regular prices and a scalar wait multiplier.
    function legacyPosting(wantId, jitterRoll) {
      const { rules } = data;
      const { rank, delayMin } = getTradeDemand({ giveId: 1, wantId, shiny: false, level: 30 });
      const wait = rank ? Math.max(rules.SHINY_MIN, delayMin * rules.SHINY_SLOW) : 0;
      return {
        rank, firstMinutes: wait * (1 + (jitterRoll * 2 - 1) * rules.JITTER),
        interval: rules.SHINY_TICK[rank], target: rules.SHINY_TARGET[rank], sure: !!rules.SHINY_SURE[rank],
        first: rules.SHINY_TICK_FIRST[rank], floor: rules.SHINY_TICK_P[rank]
      };
    }
    for (const postedAtMs of [start - 3600000, start, start + 3600000, start + 7200000]) {
      assert.equal(getTradeMarket(postedAtMs).speedMultiplier, wt.speed(postedAtMs));
      assert.equal(getTradeMarket(postedAtMs).acceptMultiplier, wt.mood(postedAtMs));
      for (const jitterRoll of [0, .5, .99999]) {
        const f = fixture({ ms: postedAtMs, roll: jitterRoll });
        for (const wantId of v33 ? [704, 653, 7, 4] : [2, 3, 4, 5]) {
          const t = f.post(wantId);
          const plan = v33 ? shinyPosting033(data, { giveId: 1, wantId, jitterRoll,
            giveFactor: wt.monScore(t.mon) / wt.score(1),
            wantFactor: wt.monScore({ id: wantId, level: 30, ivs: null }) / wt.score(wantId) })
            : legacyPosting(wantId, jitterRoll);
          assert.deepEqual([plan.rank, plan.firstMinutes, plan.interval, plan.first, plan.floor, plan.target, plan.sure],
            [t.dem, t.t0, t.tx, t.tf, t.tp, t.tt, t.sure]);
          assert.equal(t.expires, postedAtMs + 180 * minute);
          let at = postedAtMs, ready = 0;
          for (let n = 0; plan.rank; n++) {
            const speed = getTradeMarket(Math.floor(at)).speedMultiplier;
            at += (n ? plan.interval : plan.firstMinutes) * minute / speed;
            const late = at > postedAtMs + plan.target * minute;
            if (late && plan.sure) { ready = postedAtMs + plan.target * minute; break; }
            if (at > t.expires - 5 * minute) break;
            const rate = Math.max(plan.floor, plan.first * .82 ** n) * (late ? .25 : 1);
            if (f.roll(t.id + ':' + n) < rate) { ready = Math.round(at); break; }
          }
          f.check(t, t.expires);
          assert.equal(t.ready, ready);
        }
      }
    }
  });
  else test('共享行情模块与原版逐单对照：跨小时、浮动、保底及无需求', async () => {
    const { getTradeMarket, getTradeOfferStages } = await import('../shared/trade-market.mjs');
    for (const postedAtMs of [start - 3600000, start, start + 3600000, start + 7200000]) {
      const market = getTradeMarket(postedAtMs);
      assert.equal(market.acceptMultiplier, wt.mood(postedAtMs));
      assert.equal(market.speedMultiplier, wt.speed(postedAtMs));
      for (const jitterRoll of [0, .5, .99999]) {
        const f = fixture({ ms: postedAtMs, roll: jitterRoll });
        for (const [giveId, wantId] of [[2, 1], [2, 3], [1, 7], [1, 4]]) {
          const t = f.post(wantId, true, giveId);
          const plan = getTradeOfferStages({ giveId, wantId, postedAtMs, jitterRoll, level: 30 });
          assert.equal(plan.demand.delayMin, wt.delayMin(t.mon, wantId));
          assert.equal(plan.demand.rank, t.dem);
          assert.equal(plan.expiresAtMs, t.expires);
          const match = plan.stages.find(p => {
            if (p.guaranteed) return true;
            const threshold = Math.max(floorRate[t.dem], firstRate[t.dem] * .82 ** p.index) * (p.afterTarget ? .25 : 1);
            near(p.threshold, threshold);
            return f.roll(t.id + ':' + p.index) < threshold;
          });
          f.check(t, t.expires);
          assert.equal(t.ready, match?.atMs ?? 0);
        }
      }
    }
  });
}
