import { products } from './catalog.mjs';
const byId = new Map(products.map(p => [p.id,p]));
export const regions = Object.freeze({
  france: Object.freeze({label:'France métropolitaine', feeCents:590, freeFromCents:8000}),
  belgique: Object.freeze({label:'Belgique', feeCents:990, freeFromCents:12000}),
  retrait: Object.freeze({label:'Retrait fictif', feeCents:0, freeFromCents:0})
});
export function normalizeText(value) { return String(value).normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fr').trim(); }
export function selectProducts({query='',category='Tout',sort='selection'}={}) {
  const search=normalizeText(query);
  const result=products.filter(p=>(category==='Tout'||p.category===category)&&normalizeText(`${p.name} ${p.material} ${p.category}`).includes(search));
  if(sort==='price-asc') result.sort((a,b)=>a.priceCents-b.priceCents||a.id.localeCompare(b.id));
  else if(sort==='price-desc') result.sort((a,b)=>b.priceCents-a.priceCents||a.id.localeCompare(b.id));
  else if(sort==='name') result.sort((a,b)=>a.name.localeCompare(b.name,'fr')||a.id.localeCompare(b.id));
  else if(sort!=='selection') throw new RangeError('Tri inconnu.');
  return result;
}
function assertCart(cart) {
  if(!Array.isArray(cart)||cart.length>products.length) throw new TypeError('Panier invalide.');
  const ids=new Set();
  for(const line of cart) {
    const p=byId.get(line?.id);
    if(!p||ids.has(line.id)||!Number.isSafeInteger(line.quantity)||line.quantity<1||line.quantity>p.stock) throw new RangeError('Quantité ou article invalide.');
    ids.add(line.id);
  }
}
export function setQuantity(cart,id,quantity) {
  assertCart(cart);
  const p=byId.get(id);
  if(!p||!Number.isSafeInteger(quantity)||quantity<0||quantity>p.stock) throw new RangeError('Cette quantité dépasse le stock de démonstration.');
  const next=cart.filter(line=>line.id!==id).map(line=>({...line}));
  if(quantity) {
    const index=cart.findIndex(line=>line.id===id);
    if(index<0) next.push({id,quantity}); else next.splice(index,0,{id,quantity});
  }
  return next;
}
export function addProduct(cart,id) {
  return setQuantity(cart,id,(cart.find(line=>line.id===id)?.quantity??0)+1);
}
export function calculate(cart,region='france') {
  assertCart(cart);
  if(!Object.hasOwn(regions,region)) throw new RangeError('Destination inconnue.');
  const lines=cart.map(line=>({...line,name:byId.get(line.id).name,unitPriceCents:byId.get(line.id).priceCents,lineTotalCents:byId.get(line.id).priceCents*line.quantity}));
  const subtotalCents=lines.reduce((sum,line)=>sum+line.lineTotalCents,0);
  const rules=regions[region];
  const shippingCents=lines.length && subtotalCents<rules.freeFromCents ? rules.feeCents : 0;
  return { lines, count:lines.reduce((sum,line)=>sum+line.quantity,0), subtotalCents, shippingCents, totalCents:subtotalCents+shippingCents, freeShippingRemainingCents:Math.max(0,rules.freeFromCents-subtotalCents) };
}
export function serializeState(cart,region) { calculate(cart,region); return JSON.stringify({version:1,region,cart}); }
export function restoreState(raw) {
  const initial={cart:[],region:'france',warnings:[]};
  if(raw==null) return initial;
  try {
    if(typeof raw!=='string'||raw.length>100000) throw new Error();
    const parsed=JSON.parse(raw);
    if(parsed?.version!==1||!Array.isArray(parsed.cart)||parsed.cart.length>100) throw new Error();
    if(Object.hasOwn(regions,parsed.region)) initial.region=parsed.region;
    else initial.warnings.push('Destination enregistrée invalide : France sélectionnée.');
    const quantities=new Map();
    for(const line of parsed.cart) {
      const p=byId.get(line?.id);
      if(!p||!Number.isSafeInteger(line.quantity)||line.quantity<1) { initial.warnings.push('Une ligne enregistrée invalide a été retirée.'); continue; }
      const previous=quantities.get(p.id)||0;
      if(previous) initial.warnings.push('Des lignes identiques ont été regroupées.');
      const quantity=Math.min(p.stock,previous+line.quantity);
      if(quantity!==previous+line.quantity) initial.warnings.push(`${p.name} : quantité ajustée au stock de démonstration.`);
      quantities.set(p.id,quantity);
    }
    initial.cart=[...quantities].filter(([,quantity])=>quantity>0).map(([id,quantity])=>({id,quantity}));
    return initial;
  } catch { initial.warnings.push('Le panier enregistré était illisible. Un panier vide a été ouvert.'); return initial; }
}
export function createQuote(cart,region,createdAt=new Date().toISOString()) {
  if(typeof createdAt!=='string'||!Number.isFinite(Date.parse(createdAt))) throw new RangeError('Date invalide.');
  const amounts=calculate(cart,region);
  if(!amounts.count) throw new RangeError('Ajoutez un article avant d’exporter.');
  return { schemaVersion:1, type:'demo-shopping-summary', brand:'Serein — marque fictive', isOrder:false, paymentCollected:false, currency:'EUR', monetaryUnit:'integer cents', createdAt, destination:regions[region].label, shippingRules:{...regions[region]}, ...amounts, note:'Simulation uniquement. Aucun achat, réservation, paiement, taxe ou envoi. Prix, stocks, produits et livraison fictifs. Photographies illustratives.' };
}
export function formatMoney(cents) {
  if(!Number.isSafeInteger(cents)||cents<0) throw new RangeError('Montant invalide.');
  return new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(cents/100);
}
