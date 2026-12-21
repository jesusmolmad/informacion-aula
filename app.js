(() => {
  "use strict";
  const cfg = window.CLASSROOM_CONFIG;
  const $ = id => document.getElementById(id);
  const money = new Intl.NumberFormat("es-ES",{style:"currency",currency:"EUR"});
  let lastAgendaItems = null;
  let lastTaskItems = null;

  const escapeHtml = v => String(v ?? "").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[ch]));
  const escapeAttr = escapeHtml;

  function setText(id,val){const el=$(id);if(el)el.textContent=val}
  function setSync(kind,text){const el=$("syncStatus");if(!el)return;el.className=`sync-pill sync-pill--${kind}`;el.innerHTML=`<span class="sync-dot"></span>${text}`}
  function parseDate(str){
    const s=String(str||"").trim();
    const m=s.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if(!m)return null;
    return new Date(Number(m[3]),Number(m[2])-1,Number(m[1]),12,0,0);
  }
  function dayStart(d){return new Date(d.getFullYear(),d.getMonth(),d.getDate(),12,0,0)}
  function agendaInterval(str){
    const text=String(str||"").trim();
    const range=text.match(/^(\d{1,2})[–-](\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if(range){
      const [,startDay,endDay,month,year]=range;
      return {start:new Date(+year,+month-1,+startDay,12),end:new Date(+year,+month-1,+endDay,12)};
    }
    const single=parseDate(text);
    return single?{start:single,end:single}:null;
  }
  // Hora civil de España peninsular, independientemente de la zona del dispositivo.
  function madridClockKey(){
    const parts=new Intl.DateTimeFormat("en-GB",{
      timeZone:"Europe/Madrid",year:"numeric",month:"2-digit",day:"2-digit",
      hour:"2-digit",minute:"2-digit",hourCycle:"h23"
    }).formatToParts(new Date());
    const v=Object.fromEntries(parts.map(p=>[p.type,p.value]));
    return Number(`${v.year}${v.month}${v.day}${v.hour}${v.minute}`);
  }
  function cutoffKey(date,hour){
    // El registro se oculta al día siguiente a la hora indicada.
    const next=new Date(date.getFullYear(),date.getMonth(),date.getDate()+1,12);
    const pad=n=>String(n).padStart(2,"0");
    return Number(`${next.getFullYear()}${pad(next.getMonth()+1)}${pad(next.getDate())}${pad(hour)}00`);
  }
  function isAfterCutoff(date,hour){
    return Boolean(date) && madridClockKey()>=cutoffKey(date,hour);
  }
  function daysAfterEnd(str){
    const interval=agendaInterval(str);
    if(!interval)return null;
    const today=dayStart(new Date());
    const end=dayStart(interval.end);
    return Math.round((today-end)/86400000);
  }
  function relativeDateLabel(str){
    const period=agendaInterval(str); if(!period)return "SIN FECHA";
    const d=period.start;
    const elapsed=daysAfterEnd(str);
    if(elapsed>0)return elapsed===1?"FINALIZADO AYER":`FINALIZADO HACE ${elapsed} DÍAS`;
    const today=dayStart(new Date()); const target=dayStart(d);
    const diff=Math.round((target-today)/86400000);
    if(diff===0)return "HOY";
    if(diff===1)return "MAÑANA";
    if(diff>1 && diff<=7)return `EN ${diff} DÍAS`;
    if(diff<0)return "EN CURSO";
    return "PRÓXIMO";
  }
  function agendaClass(tipo){
    const t=String(tipo||"").toLowerCase();
    if(t.includes("evento"))return "event";
    if(t.includes("límite")||t.includes("limite"))return "deadline";
    if(t.includes("pago"))return "payment";
    if(t.includes("aviso"))return "notice";
    return "reminder";
  }
  function agendaIcon(tipo){
    const t=String(tipo||"").toLowerCase();
    if(t.includes("evento"))return "🎉";
    if(t.includes("límite")||t.includes("limite"))return "⏰";
    if(t.includes("pago"))return "💶";
    if(t.includes("aviso"))return "🔔";
    return "📌";
  }
  function dateParts(str){
    const s=String(str||"").trim();
    if(!s || /sin fecha/i.test(s)) return {kind:"none",label:"SIN FECHA"};
    const range=s.match(/^(\d{1,2})[–-](\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if(range){
      return {kind:"range",label:`${range[1]}–${range[2]}`,month:new Intl.DateTimeFormat("es-ES",{month:"short"}).format(new Date(+range[4],+range[3]-1,1)).replace(".","").toUpperCase(),year:range[4]};
    }
    const m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if(m){
      return {kind:"date",day:m[1],month:new Intl.DateTimeFormat("es-ES",{month:"short"}).format(new Date(+m[3],+m[2]-1,1)).replace(".","").toUpperCase(),year:m[3]};
    }
    return {kind:"text",label:s};
  }
  function sortAgenda(items){
    return [...items].sort((a,b)=>{
      const da=agendaInterval(a.fecha)?.start, db=agendaInterval(b.fecha)?.start;
      if(da && db) return da-db;
      if(da) return -1;
      if(db) return 1;
      return 0;
    });
  }
  function renderAgenda(items){
    lastAgendaItems=items;
    const box=$("agendaList"); if(!box)return;
    const visible=sortAgenda((items||[]).filter(i=>{
      if(["completado","cancelado"].includes(String(i.estado||"").toLowerCase()))return false;
      const period=agendaInterval(i.fecha);
      return !period || !isAfterCutoff(period.end,3);
    }));
    if(!visible.length){box.innerHTML='<div class="empty-state">No hay fechas próximas registradas.</div>';return}
    const expandedKeys=new Set([...box.querySelectorAll('details.agenda-details[open]')].map(el=>el.dataset.agendaKey));
    box.innerHTML=visible.map(i=>{
      const overdue=daysAfterEnd(i.fecha)>0;
      const cls=overdue?"expired":agendaClass(i.tipo);
      const d=dateParts(i.fecha);
      const dateMarkup = d.kind==="date"
        ? `<span class="date-day">${escapeHtml(d.day)}</span><span class="date-month">${escapeHtml(d.month)}</span><span class="date-year">${escapeHtml(d.year)}</span>`
        : d.kind==="range"
        ? `<span class="date-range">${escapeHtml(d.label)}</span><span class="date-month">${escapeHtml(d.month)}</span><span class="date-year">${escapeHtml(d.year)}</span>`
        : `<span class="date-range">${escapeHtml(d.label)}</span>`;
      const button=i.enlace&&/^https?:\/\//i.test(i.enlace)
        ? `<button class="action-button" type="button" data-open-url="${escapeAttr(i.enlace)}">Ver información</button>`:"";
      const action=i.accion?`<div class="agenda-action"><span class="agenda-action__label">Lo importante</span><span class="agenda-action__text">${escapeHtml(i.accion)}</span></div>`:"";
      const agendaKey=encodeURIComponent(`${i.fecha}|${i.titulo}`);
      const detail=i.detalle?`<details class="agenda-details" data-agenda-key="${escapeAttr(agendaKey)}" ${expandedKeys.has(agendaKey)?"open":""}><summary>Ver detalles del aviso</summary><p>${escapeHtml(i.detalle)}</p></details>`:"";
      return `<article class="agenda-card agenda-card--${cls}">
        <div class="agenda-datepanel">
          ${dateMarkup}
          <span class="when-badge">${relativeDateLabel(i.fecha)}</span>
        </div>
        <div class="agenda-card__content">
          <div class="agenda-card__topline">
            <div class="agenda-card__identity">
              <div class="agenda-icon">${agendaIcon(i.tipo)}</div>
              <div>
                <span class="agenda-type">${escapeHtml(i.tipo||"Recordatorio")}</span>
                <h3>${escapeHtml(i.titulo||"Recordatorio")}</h3>
              </div>
            </div>
          </div>
          ${action}
          ${detail}
          ${(i.importe||button)?`<div class="agenda-card__footer">${i.importe?`<span class="agenda-amount">💶 ${escapeHtml(i.importe)}</span>`:"<span></span>"}${button}</div>`:""}
        </div>
      </article>`;
    }).join("");
  }
  function extractBreakfast(payload){
    const data={};
    rows(payload).forEach(r=>{
      const label=String(r.c?.[0]?.f??r.c?.[0]?.v??"").trim();
      if(label)data[label]={amount:r.c?.[1]?.v??r.c?.[1]?.f??null,link:r.c?.[2]?.v??r.c?.[2]?.f??""};
    });
    const number=label=>Number(data[label]?.amount||0);
    const cake=data["Bizcocho"]?.amount;
    const pay=data["Aportación por niño"]?.amount;
    return {
      drink:number("Batidos de cacao COVI · 5 × 1 L"),
      bag:number("Bolsa reutilizable"),
      cake:cake==null||cake===""?null:Number(cake),
      count:number("Número de niños")||16,
      paid:number("Total efectivamente recaudado"),
      fee:pay==null||pay===""?null:Number(pay),
      receipts:[
        {label:"Ticket de batidos y bolsa",url:"ticket-batidos.png"},
        {label:"Justificante del bizcocho",url:"ticket-bizcocho.png"}
      ].filter(r=>Boolean(r.url))
    };
  }
  function renderBreakfast(b){
    const box=$("breakfastSummary");if(!box)return;
    const total=b.drink+b.bag+(b.cake??0);
    const perChild=b.count?total/b.count:0;
    const hasCake=b.cake!==null;
    const finalFee=b.fee!==null&&Number.isFinite(b.fee);
    const format=n=>money.format(n);
    box.innerHTML=`
      <div class="breakfast-kpis">
        <article class="breakfast-kpi"><span>Gastos del desayuno</span><strong>${format(total)}</strong><small>Batidos, bolsa y bizcocho</small></article>
        <article class="breakfast-kpi"><span>Niños</span><strong>${b.count}</strong><small>Reparto entre toda la clase</small></article>
        <article class="breakfast-kpi breakfast-kpi--highlight"><span>Coste por niño</span><strong>${format(perChild)}</strong><small>Importe aproximado</small></article>
      </div>
      <div class="breakfast-breakdown">
        <div><span>Batidos de cacao · 5 litros</span><b>${format(b.drink)}</b></div>
        <div><span>Bolsa reutilizable</span><b>${format(b.bag)}</b></div>
        <div><span>Bizcocho</span><b>${hasCake?format(b.cake):"Por confirmar"}</b></div>
        <div class="breakfast-breakdown__final"><span>Total</span><b>${format(total)}</b></div>
        ${finalFee?`<div><span>Aportación por niño</span><b>${format(b.fee)}</b></div>`:""}
      </div>
      ${b.receipts?.length?`<div class="breakfast-receipts"><h3>Tickets y justificantes</h3>${b.receipts.map(r=>`<button type="button" class="receipt-button" data-open-url="${escapeAttr(r.url)}">${escapeHtml(r.label)} ↗</button>`).join("")}</div>`:""}
      <p class="breakfast-caveat">El desayuno es una cuenta separada del bote ordinario.</p>`;
  }
  function extractBreakfastPayments(payload){
    return rows(payload).map(r=>({
      n:Number(r.c?.[0]?.v??0),
      status:String(r.c?.[2]?.f??r.c?.[2]?.v??"Sin confirmar").trim(),
      amount:Number(r.c?.[3]?.v??0)
    })).filter(r=>r.n>=1&&r.n<=16).sort((a,b)=>a.n-b.n);
  }
  function renderBreakfastPayments(items){
    const box=$("breakfastPayments");if(!box)return;
    if(!items?.length){box.innerHTML='<div class="empty-state">No se ha podido cargar el control de pagos.</div>';return}
    const completed=items.filter(i=>i.status.toLowerCase()==="pagado");
    const remaining=items.filter(i=>i.status.toLowerCase()!=="pagado");
    const total=items.reduce((sum,i)=>sum+i.amount,0);
    const label=(item)=>`Familia ${String(item.n).padStart(2,"0")}`;
    const list=(items,paid)=>items.length?`<ul class="breakfast-payment-list">${items.map(i=>`<li><span>${label(i)}</span><strong>${paid?"Recibido":"Por confirmar"}</strong></li>`).join("")}</ul>`:'<p class="breakfast-payment-empty">Ninguno de momento.</p>';
    box.innerHTML=`<div class="breakfast-payments__heading"><h3>Estado de los pagos</h3><span>${completed.length} de ${items.length} confirmados · ${money.format(total)} recibido</span></div>
      <p class="breakfast-payments__info">Seguimiento por número, sin mostrar nombres de menores ni de familias.</p>
      <div class="breakfast-payments__columns">
        <section><h4>Recibidos (${completed.length})</h4>${list(completed,true)}</section>
        <section><h4>Por confirmar (${remaining.length})</h4>${list(remaining,false)}</section>
      </div>`;
  }
  function renderSummary(s){
    setText("saldoActual",money.format(Number(s.saldoActual||0)));
    setText("totalIngresado",money.format(Number(s.totalIngresado||0)));
    setText("totalGastado",money.format(Number(s.totalGastado||0)));
    setText("saldoComprometido",money.format(Number(s.saldoComprometido??s.saldoActual??0)));
    setText("aportacionFamilia",money.format(Number(s.aportacionFamilia||0)));
    setText("aportacionPrevista",money.format(Number(s.aportacionPrevista||0)));
    setText("familiasPendientes",String(s.familiasPendientes??0));
    const total=Number(s.familiasTotal||0), paid=Number(s.familiasPagadas||0);
    setText("familyProgressTitle",`${paid} de ${total} familias han aportado`);
    setText("familyCounter",`${paid} / ${total}`);
    const bar=$("familyProgress");if(bar)bar.style.width=(total?Math.min(100,(paid/total)*100):0)+"%";
  }
  function purchaseStatusClass(s){
    const t=String(s||"").toLowerCase();
    if(t.includes("pag"))return "paid";
    if(t.includes("encarg"))return "ordered";
    if(t.includes("cancel"))return "cancelled";
    return "planned";
  }
  function renderPurchases(items){
    const box=$("purchasesList");if(!box)return;
    const visible=(items||[]).filter(i=>String(i.estado||"").toLowerCase()!=="cancelada");
    if(!visible.length){box.innerHTML='<div class="empty-state">No hay compras previstas.</div>';return}
    box.innerHTML=visible.map(i=>`<article class="purchase-item">
      <div><strong>${escapeHtml(i.concepto||"Compra")}</strong>
        ${i.observaciones?`<p>${escapeHtml(i.observaciones)}</p>`:""}
        <div class="purchase-meta"><span>${escapeHtml(i.fecha||"")}</span><span>${Number(i.unidades||0)} ud.</span><span>${money.format(Number(i.precioUnidad||0))}/ud.</span></div>
      </div>
      <div><div class="purchase-price">${money.format(Number(i.costeTotal||0))}</div><div class="purchase-status purchase-status--${purchaseStatusClass(i.estado)}">${escapeHtml(i.estado||"Prevista")}</div></div>
    </article>`).join("");
  }
  function renderMovements(items){
    const box=$("movementsList");if(!box)return;
    if(!items?.length){box.innerHTML='<div class="empty-state">Todavía no hay movimientos registrados.</div>';return}
    box.innerHTML=items.map(i=>{
      const income=String(i.tipo||"").toLowerCase().includes("ingreso"), cls=income?"income":"expense", sign=income?"+":"−";
      return `<article class="movement">
        <div class="movement-icon movement-icon--${cls}">${sign}</div>
        <div><strong>${escapeHtml(i.concepto||"Movimiento")}</strong><div class="movement-meta"><span>${escapeHtml(i.fecha||"")}</span><span>${escapeHtml(i.tipo||"")}</span></div>${i.observaciones?`<p>${escapeHtml(i.observaciones)}</p>`:""}</div>
        <div class="movement-amount movement-amount--${cls}">${sign}${money.format(Math.abs(Number(i.importe||0)))}</div>
      </article>`;
    }).join("");
  }
  function renderReceipts(items){
    const box=$("receiptsList");if(!box)return;
    const docs=(items||[]).filter(i=>/^https?:\/\//i.test(String(i.referencia||"").trim()));
    if(!docs.length){box.innerHTML='<div class="empty-state">Todavía no hay justificantes disponibles.</div>';return}
    box.innerHTML=docs.map(i=>`<article class="receipt"><div><strong>${escapeHtml(i.concepto||"Compra")}</strong><div class="receipt-meta"><span>${escapeHtml(i.fecha||"")}</span><span>${money.format(Math.abs(Number(i.importe||0)))}</span></div></div><button class="receipt-button" type="button" data-open-url="${escapeAttr(i.referencia)}">Ver ticket o factura</button></article>`).join("");
  }
  function gviz(sheet){
    return new Promise((resolve,reject)=>{
      const cb="__gviz_"+Math.random().toString(36).slice(2),script=document.createElement("script");
      const timer=setTimeout(()=>cleanup(new Error("timeout")),10000);
      function cleanup(err,payload){clearTimeout(timer);delete window[cb];script.remove();err?reject(err):resolve(payload)}
      window[cb]=payload=>cleanup(null,payload);script.onerror=()=>cleanup(new Error("load"));
      script.src=`https://docs.google.com/spreadsheets/d/${encodeURIComponent(cfg.spreadsheetId)}/gviz/tq?sheet=${encodeURIComponent(sheet)}&headers=1&tqx=responseHandler:${cb}`;
      document.head.appendChild(script);
    });
  }
  function extractSummary(p){
    const map={};(p.table?.rows||[]).forEach(r=>{const k=r.c?.[0]?.v;if(k){const c=r.c?.[1];map[String(k).trim()]={raw:c?.v,fmt:c?.f??c?.v??""}}});
    const raw=k=>map[k]?.raw, fb=cfg.fallback.summary;
    return {
      aportacionFamilia:Number(raw("Aportación por familia")??fb.aportacionFamilia),
      familiasTotal:Number(raw("N.º de familias")??fb.familiasTotal),
      familiasPagadas:Number(raw("Familias que han pagado")??fb.familiasPagadas),
      familiasPendientes:Number(raw("Familias pendientes")??fb.familiasPendientes),
      aportacionPrevista:Number(raw("Aportación prevista")??fb.aportacionPrevista),
      totalIngresado:Number(raw("Total ingresado")??fb.totalIngresado),
      totalGastado:Number(raw("Total gastado")??fb.totalGastado),
      saldoActual:Number(raw("Saldo actual")??fb.saldoActual),
      totalCompromisos:Number(raw("Total compromisos")??fb.totalCompromisos),
      saldoComprometido:Number(raw("Saldo tras compromisos")??fb.saldoComprometido)
    };
  }
  const rows=p=>(p.table?.rows||[]).filter(r=>r.c?.some(Boolean));
  function extractAgenda(p){return rows(p).map(r=>({fecha:r.c?.[0]?.f??r.c?.[0]?.v??"",tipo:r.c?.[1]?.f??r.c?.[1]?.v??"",titulo:r.c?.[2]?.f??r.c?.[2]?.v??"",detalle:r.c?.[3]?.f??r.c?.[3]?.v??"",importe:r.c?.[4]?.f??r.c?.[4]?.v??"",estado:r.c?.[5]?.f??r.c?.[5]?.v??"",enlace:r.c?.[6]?.f??r.c?.[6]?.v??"",accion:r.c?.[7]?.f??r.c?.[7]?.v??""})).filter(x=>x.titulo)}
  function extractPurchases(p){return rows(p).map(r=>({fecha:r.c?.[0]?.f??r.c?.[0]?.v??"",concepto:r.c?.[1]?.f??r.c?.[1]?.v??"",unidades:Number(r.c?.[2]?.v??0),precioUnidad:Number(r.c?.[3]?.v??0),costeTotal:Number(r.c?.[4]?.v??0),estado:r.c?.[5]?.f??r.c?.[5]?.v??"",observaciones:r.c?.[6]?.f??r.c?.[6]?.v??""})).filter(x=>x.concepto)}
  function extractMovements(p){return rows(p).map(r=>({fecha:r.c?.[0]?.f??r.c?.[0]?.v??"",concepto:r.c?.[1]?.f??r.c?.[1]?.v??"",tipo:r.c?.[2]?.f??r.c?.[2]?.v??"",importe:Number(r.c?.[3]?.v??0),observaciones:r.c?.[4]?.f??r.c?.[4]?.v??"",referencia:r.c?.[5]?.f??r.c?.[5]?.v??""})).filter(x=>x.concepto||x.importe)}
  function extractTasks(payload){
    return rows(payload).map(r=>({fecha:r.c?.[0]?.f??r.c?.[0]?.v??"",tarea:r.c?.[1]?.f??r.c?.[1]?.v??"",detalle:r.c?.[2]?.f??r.c?.[2]?.v??"",destinatarios:r.c?.[3]?.f??r.c?.[3]?.v??"",estado:r.c?.[4]?.f??r.c?.[4]?.v??"",enlace:r.c?.[5]?.f??r.c?.[5]?.v??""})).filter(t=>t.tarea);
  }
  function renderTasks(items){
    lastTaskItems=items;
    const box=$("tasksList");if(!box)return;
    const active=(items||[]).filter(x=>{
      if(["completado","cancelado"].includes(String(x.estado||"").toLowerCase()))return false;
      const d=parseDate(x.fecha);
      return !d || !isAfterCutoff(d,10);
    }).sort((a,b)=>(parseDate(b.fecha)?.getTime()||0)-(parseDate(a.fecha)?.getTime()||0));
    if(!active.length){box.innerHTML='<div class="empty-state">No hay tareas recientes pendientes.</div>';return}
    let prior="";
    box.innerHTML=active.map(x=>{
      const date=String(x.fecha||"Sin fecha");const header=date!==prior?`<h3 class="task-date">📅 ${escapeHtml(date)}</h3>`:"";prior=date;
      const special=/solo/i.test(String(x.destinatarios||""));
      const link=/^https?:\/\//i.test(String(x.enlace||""))?`<button class="task-button" type="button" data-open-url="${escapeAttr(x.enlace)}">Ver documento</button>`:"";
      return `${header}<article class="task-item ${special?"task-item--conditional":""}"><span class="task-icon">${special?"📖":"✏️"}</span><div><span class="task-tag">${special?"SOLO ALGUNOS ALUMNOS":"TODA LA CLASE"}</span><h4>${escapeHtml(x.tarea)}</h4><p>${escapeHtml(x.detalle)}</p>${special?`<small>${escapeHtml(x.destinatarios)}</small>`:""}${link}</div></article>`;
    }).join("");
  }

  function stampText(){
    return new Intl.DateTimeFormat("es-ES",{dateStyle:"short",timeStyle:"short"}).format(new Date());
  }

  function renderBaseFallback(){
    renderSummary(cfg.fallback.summary);
    renderPurchases(cfg.fallback.compras);
    renderMovements(cfg.fallback.movimientos);
    renderReceipts(cfg.fallback.movimientos);
    renderBreakfast({drink:6.85,bag:0.16,cake:16.20,count:16,fee:null,paid:0,receipts:[]});
    setText("lastSync","Conectando con Google Sheets…");
    setSync("loading","Conectando con Google Sheets…");
    const taskBox=$("tasksList");if(taskBox)taskBox.innerHTML='<div class="empty-state">Cargando tareas…</div>';
    const agendaBox=$("agendaList");
    if(agendaBox) agendaBox.innerHTML='<div class="empty-state">Cargando agenda…</div>';
  }

  async function loadAgenda(){
    const payload=await gviz(cfg.sheets.agenda);
    const items=extractAgenda(payload);
    if(!items.length) throw new Error("Agenda vacía");
    renderAgenda(items);
    return items.length;
  }

  async function load(){
    setSync("loading","Actualizando datos…");
    const agendaPromise=loadAgenda();
    const taskPromise=gviz(cfg.sheets.tareas);

    const [summaryResult,movementsResult,purchasesResult,agendaResult,taskResult,breakfastResult,paymentsResult]=await Promise.allSettled([
      gviz(cfg.sheets.resumen),
      gviz(cfg.sheets.movimientos),
      gviz(cfg.sheets.compras),
      agendaPromise,
      taskPromise,
      gviz(cfg.sheets.desayuno),
      gviz(cfg.sheets.pagosDesayuno)
    ]);

    if(summaryResult.status==="fulfilled"){
      renderSummary(extractSummary(summaryResult.value));
    }

    let currentMovements=cfg.fallback.movimientos;
    if(movementsResult.status==="fulfilled"){
      const m=extractMovements(movementsResult.value);
      if(m.length) currentMovements=m;
    }
    renderMovements(currentMovements);
    renderReceipts(currentMovements);

    if(purchasesResult.status==="fulfilled"){
      const c=extractPurchases(purchasesResult.value);
      renderPurchases(c.length?c:cfg.fallback.compras);
    }

    if(agendaResult.status==="rejected"){
      console.warn("No se pudo cargar Agenda desde Google Sheets:",agendaResult.reason);
      renderAgenda(cfg.fallback.agenda);
    }

    if(breakfastResult.status==="fulfilled")renderBreakfast(extractBreakfast(breakfastResult.value));
    else console.warn("No se pudo cargar el desayuno",breakfastResult.reason);
    if(paymentsResult.status==="fulfilled")renderBreakfastPayments(extractBreakfastPayments(paymentsResult.value));
    else {console.warn("No se pudo cargar el control de pagos",paymentsResult.reason);renderBreakfastPayments([])};
    if(taskResult.status==="fulfilled")renderTasks(extractTasks(taskResult.value));
    else{console.warn("No se pudieron cargar las tareas",taskResult.reason);renderTasks(cfg.fallback.tareas)}
    const anyFailed=[summaryResult,movementsResult,purchasesResult,agendaResult,taskResult,breakfastResult,paymentsResult].some(r=>r.status==="rejected");
    setText("lastSync",`${anyFailed?"Actualización parcial":"Datos sincronizados"}: ${stampText()}.`);
    setSync(anyFailed?"error":"ok",anyFailed?"Algunos datos usan copia de respaldo":"Datos actualizados desde Google Sheets");
    settleHash();
  }

  // Enlaces directos (#desayuno, #agenda, etc.). La sección existe desde el
  // principio, pero el contenido se carga después desde Google Sheets y puede
  // cambiar la altura de los bloques anteriores. Reposicionar tras la carga.
  function goToHash(behavior="instant"){
    const id=decodeURIComponent(location.hash.slice(1));
    if(!id)return;
    const section=document.getElementById(id);
    if(!section)return;
    section.scrollIntoView({behavior:behavior==="smooth"?"smooth":"auto",block:"start"});
  }
  function settleHash(){
    if(!location.hash)return;
    requestAnimationFrame(()=>goToHash());
    setTimeout(()=>goToHash(),250);
    setTimeout(()=>goToHash(),850);
  }
  window.addEventListener("hashchange",()=>settleHash());
  window.addEventListener("pageshow",()=>settleHash());
  window.addEventListener("load",()=>settleHash(),{once:true});

  document.addEventListener("click",e=>{
    const scrollBtn=e.target.closest("[data-scroll]");
    if(scrollBtn){
      const target=document.getElementById(scrollBtn.dataset.scroll);
      if(target){
        history.replaceState(null,"",`#${encodeURIComponent(scrollBtn.dataset.scroll)}`);
        target.scrollIntoView({behavior:"smooth",block:"start"});
      }
      return;
    }
    const openBtn=e.target.closest("[data-open-url]");
    if(openBtn){
      window.open(openBtn.dataset.openUrl,"_blank","noopener,noreferrer");
    }
  });
  $("refreshButton")?.addEventListener("click",load);

  // Recalcular la visibilidad al cambiar la hora, sin exigir pulsar Actualizar.
  setInterval(()=>{
    if(lastAgendaItems)renderAgenda(lastAgendaItems);
    if(lastTaskItems)renderTasks(lastTaskItems);
  },60*1000);

  renderBaseFallback();
  settleHash();
  load();
})();