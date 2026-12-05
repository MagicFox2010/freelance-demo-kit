import { products, categories } from './catalog.mjs';
import {selectProducts,addProduct,setQuantity,calculate,restoreState,serializeState,createQuote,formatMoney,regions} from './logic.mjs';
const $=selector=>document.querySelector(selector);
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const plus='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const minus='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>';
const KEY='serein-demo-cart-v1';
let saved;
try { saved=restoreState(localStorage.getItem(KEY)); } catch { saved=restoreState(null); saved.warnings.push('Le stockage local est indisponible. Votre panier reste utilisable pendant cette visite.'); }
let {cart,region}=saved;
let category='Tout',query='',sort='selection',detailId=null,toastTimer;
function notify(text) { const element=$('#toast');element.textContent=text;element.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>element.hidden=true,3500); }
function storageNote(message) { const element=$('#storage-note');element.textContent=message;element.hidden=false; }
if(saved.warnings.length) storageNote(saved.warnings.join(' '));
function persist() { try { localStorage.setItem(KEY,serializeState(cart,region)); } catch {storageNote('Le panier ne peut pas être enregistré sur cet appareil. Il reste utilisable pendant cette visite.');} }
function openDialog(id) { const dialog=document.getElementById(id);if(!dialog.open) dialog.showModal(); }
function remaining(p) {return p.stock-(cart.find(line=>line.id===p.id)?.quantity??0);}
function renderCatalog() {
  $('#categories').innerHTML=categories.map(label=>`<button class="category" data-category="${escape(label)}" aria-pressed="${category===label}">${escape(label)}</button>`).join('');
  const visible=selectProducts({query,category,sort});
  $('#result-count').textContent=`${visible.length} objet${visible.length>1?'s':''}`;
  $('#empty-results').hidden=visible.length>0;
  $('#product-grid').innerHTML=visible.map(p=>`<article class="product-card" data-product="${p.id}"><button class="product-image" data-detail="${p.id}" aria-label="Voir ${escape(p.name)}"><img src="assets/${p.image}" alt="${escape(p.alt)}" width="900" height="1125" loading="lazy">${p.stock===0?'<span class="stock-label">Indisponible</span>':p.stock<=3?'<span class="stock-label">Petite quantité</span>':''}</button><div class="product-meta"><h3><button class="product-name" data-detail="${p.id}">${escape(p.name)}</button></h3><p class="product-price">${formatMoney(p.priceCents)}</p></div><p class="material">${escape(p.material)}</p><button class="add-button" data-add="${p.id}" ${remaining(p)<=0?'disabled':''}><span>${p.stock===0?'Indisponible':remaining(p)<=0?'Stock ajouté au panier':'Ajouter au panier'}</span>${plus}</button></article>`).join('');
}
function renderDetail() {
  const p=products.find(p=>p.id===detailId); if(!p)return;
  $('#product-detail').innerHTML=`<div class="detail-layout"><img class="detail-image" src="assets/${p.image}" alt="${escape(p.alt)}" width="900" height="1125"><div class="detail-copy"><h2 id="detail-name">${escape(p.name)}</h2><p class="material">${escape(p.material)}</p><p class="detail-price">${formatMoney(p.priceCents)}</p><p class="detail-description">${escape(p.detail)}</p><div class="detail-specs"><p>${escape(p.dimensions)}</p><p>${escape(p.care)}</p><p>${p.stock?`${p.stock} en stock de démonstration`:'Indisponible dans la démonstration'}</p></div><button class="button" data-add="${p.id}" ${remaining(p)<=0?'disabled':''}>${remaining(p)>0?'Ajouter au panier':p.stock?'Stock déjà dans le panier':'Indisponible'} ${plus}</button><p class="detail-note">Produit fictif. La photographie est illustrative. Aucun achat possible.</p></div></div>`;
}
function renderCart(focusId) {
  const amounts=calculate(cart,region);
  $('#cart-count').textContent=String(amounts.count);
  $('#open-cart').setAttribute('aria-label',`Ouvrir le panier, ${amounts.count} article${amounts.count>1?'s':''}`);
  $('#cart-lines').innerHTML=cart.length?cart.map(line=>{const p=products.find(p=>p.id===line.id);return `<article class="cart-line"><img src="assets/${p.image}" alt="" width="76" height="102"><div><div class="cart-item-top"><h3>${escape(p.name)}</h3><button class="remove-line" data-remove="${p.id}" aria-label="Retirer ${escape(p.name)}">Retirer</button></div><p class="cart-line-price">${formatMoney(p.priceCents)} / pièce</p><div class="quantity-control"><div class="quantity-stepper"><button id="minus-${p.id}" data-quantity="${p.id}" data-delta="-1" aria-label="Diminuer la quantité de ${escape(p.name)}">${minus}</button><output aria-label="Quantité de ${escape(p.name)}">${line.quantity}</output><button id="plus-${p.id}" data-quantity="${p.id}" data-delta="1" aria-label="Augmenter la quantité de ${escape(p.name)}" ${line.quantity>=p.stock?'disabled':''}>${plus}</button></div><p class="line-total">${formatMoney(p.priceCents*line.quantity)}</p></div><p class="stock-note">${line.quantity>=p.stock?'Stock maximal atteint':`${p.stock} disponibles dans cette simulation`}</p></div></article>`;}).join(''):`<div class="cart-empty"><h3>Un peu de place pour vos envies.</h3><p>Votre panier est vide. Parcourez les objets et composez votre sélection.</p><button class="button secondary" data-close="cart-dialog">Explorer la collection</button></div>`;
  $('#cart-summary').innerHTML=cart.length?`<div class="shipping-select"><label for="destination">Destination de simulation</label><select id="destination">${Object.entries(regions).map(([key,value])=>`<option value="${key}" ${key===region?'selected':''}>${value.label}</option>`).join('')}</select><p class="shipping-info">${region==='retrait'?'Retrait fictif : gratuit. Aucune adresse de retrait réelle.':`${formatMoney(regions[region].feeCents)} de livraison, offerte dès ${formatMoney(regions[region].freeFromCents)} d’articles. ${amounts.freeShippingRemainingCents?`Encore ${formatMoney(amounts.freeShippingRemainingCents)} pour atteindre ce seuil.`:'Seuil atteint.'}`}</p></div><dl class="totals"><div><dt>Articles (${amounts.count})</dt><dd>${formatMoney(amounts.subtotalCents)}</dd></div><div><dt>Livraison estimée</dt><dd>${formatMoney(amounts.shippingCents)}</dd></div><div class="total"><dt>Total simulé</dt><dd id="grand-total">${formatMoney(amounts.totalCents)}</dd></div></dl><button class="button export-button" id="export-quote">Exporter le récapitulatif JSON <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M5 17v4h14v-4"/></svg></button><p class="local-note">Aucun achat, paiement ou envoi. Aucune taxe calculée. Le fichier contient le détail des montants en centimes.</p>`:'';
  if(focusId) { const target=document.getElementById(focusId); if(target&&!target.disabled)target.focus();else $('#cart-dialog [data-close]').focus(); }
}
function updateCart(next,message,focusId) { cart=next;persist();renderCatalog();renderCart(focusId);if(detailId)renderDetail();if(message)notify(message); }
document.addEventListener('click',event=>{
  const button=event.target.closest('button');if(!button)return;
  if(button.dataset.close) document.getElementById(button.dataset.close).close();
  if(button.dataset.category){category=button.dataset.category;renderCatalog();[...document.querySelectorAll('[data-category]')].find(b=>b.dataset.category===category)?.focus();}
  if(button.dataset.detail){detailId=button.dataset.detail;renderDetail();openDialog('product-dialog');}
  if(button.dataset.add){try { const p=products.find(p=>p.id===button.dataset.add);const focusRestore=button.closest('#product-dialog')?null:button.dataset.add;updateCart(addProduct(cart,p.id),`${p.name} ajouté au panier.`);if($('#product-dialog').open)$('#product-dialog').close();if(focusRestore){const current=document.querySelector(`[data-add="${focusRestore}"]`);(current?.disabled?document.querySelector(`[data-detail="${focusRestore}"]`):current)?.focus();}}catch(error){notify(error.message);}}
  if(button.dataset.quantity){const id=button.dataset.quantity;const quantity=cart.find(line=>line.id===id).quantity+Number(button.dataset.delta);try{updateCart(setQuantity(cart,id,quantity),quantity?'Quantité mise à jour.':'Article retiré du panier.',button.id);}catch(error){notify(error.message);}}
  if(button.dataset.remove)updateCart(setQuantity(cart,button.dataset.remove,0),'Article retiré du panier.','removed');
  if(button.id==='export-quote'){const data=createQuote(cart,region);const blob=new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='serein-recapitulatif-demo.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);notify('Récapitulatif téléchargé. Aucune commande envoyée.');}
});
$('#search').addEventListener('input',event=>{query=event.target.value;renderCatalog();});
$('#sort').addEventListener('change',event=>{sort=event.target.value;renderCatalog();});
$('#reset-filters').addEventListener('click',()=>{query='';category='Tout';sort='selection';$('#search').value='';$('#sort').value='selection';renderCatalog();$('#search').focus();});
$('#open-cart').addEventListener('click',()=>{renderCart();openDialog('cart-dialog');});
for(const id of ['open-info','about-concept'])document.getElementById(id).addEventListener('click',()=>openDialog('info-dialog'));
$('#cart-dialog').addEventListener('change',event=>{if(event.target.id==='destination'){region=event.target.value;persist();renderCart('destination');}});
for(const dialog of document.querySelectorAll('dialog'))dialog.addEventListener('click',event=>{if(event.target===dialog){const bounds=dialog.getBoundingClientRect();if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)dialog.close();}});
for(const dialog of document.querySelectorAll('dialog'))dialog.addEventListener('keydown',event=>{
  if(event.key!=='Tab')return;
  const focusable=[...dialog.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),[tabindex="0"]')].filter(element=>element.getClientRects().length);
  const first=focusable[0],last=focusable.at(-1);
  if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
  else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
});
$('#product-dialog').addEventListener('close',()=>document.querySelector(`[data-detail="${detailId}"]`)?.focus());
renderCatalog();renderCart();
