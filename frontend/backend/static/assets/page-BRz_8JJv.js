import{u as ie,j as o,I as ye,f as _e,h as je,r as u,_ as Se}from"./index-olPbFgJY.js";import{w as Z,f as ke}from"./gridjs.production.es.min-DVyKZCVL.js";import{c as M,g as ve,f as De}from"./api-DAX5InEX.js";import{T as Ne}from"./bootstrap.esm-TyseuafR.js";import{O as Ee}from"./OperatorsColumnsDropdown-CtUkXO_9.js";import{C as $,b as ne,a as Le}from"./Card-BZgdKxP1.js";import{B as le}from"./Badge-D3f4FkqP.js";import{u as Ve,f as G,a as Be}from"./useGlobalTimeFilter-Cq2YCHme.js";import"./httpClient--pZXXSAY.js";import"./createPopper-D5jFDoen.js";/* empty css                       */const Ae=({operator:p,activeFilters:S})=>{const{t:_,i18n:v}=ie(),L={opening_score:10,discovery_score:25,presentation_score:30,objection_score:20,closing_score:15,total_score:100},D=r=>r>=80?"success":r>=60?"warning":"danger",V=(()=>{const r=["opening_score","discovery_score","presentation_score","objection_score","closing_score"];let w=0;return p.metrics.forEach(A=>{r.includes(A.column_name)&&(w+=parseFloat(A.value)||0)}),w.toFixed(0)})(),W=r=>{var w;return((w=S==null?void 0:S.columnVisibility)==null?void 0:w[r])!==!1};return o.jsx($,{className:"operator-card mb-3",children:o.jsxs($.Body,{children:[o.jsxs("div",{className:"operator-card-header",children:[o.jsxs("div",{className:"operator-card-main-info",children:[o.jsxs("div",{className:"d-flex align-items-center gap-2 mb-2",children:[o.jsx(ye,{icon:"mdi:account",width:20,height:20}),o.jsx("span",{className:"operator-card-name",children:p.operator_name})]}),o.jsxs("div",{className:"operator-card-calls text-muted",children:[p.total_calls," ",_("dashboard.calls")]})]}),o.jsx("div",{className:"operator-card-score",children:o.jsxs(le,{bg:D(parseFloat(V)),className:"operator-card-score-badge",children:[V,"%"]})})]}),o.jsx("hr",{className:"operator-card-divider"}),o.jsxs("div",{className:"operator-card-fields",children:[p.metrics.filter(r=>L[r.column_name]&&W(r.column_name)).map(r=>{const w=r.value;if(w==null||w==="-")return null;const I=L[r.column_name],H=parseFloat(w)/I*100;return o.jsxs("div",{className:"operator-card-field",children:[o.jsxs("span",{className:"operator-card-field-label",children:[M(r.column_name,v.language),":"]}),o.jsxs(le,{bg:D(H),className:"operator-card-field-badge",children:[H.toFixed(0),"%"]})]},r.column_name)}),p.metrics.filter(r=>!L[r.column_name]&&r.column_name!=="total_score"&&W(r.column_name)).map(r=>{const w=r.value;return w==null||w==="-"?null:o.jsxs("div",{className:"operator-card-field",children:[o.jsxs("span",{className:"operator-card-field-label",children:[M(r.column_name,v.language),":"]}),o.jsx("span",{className:"operator-card-field-value",children:w})]},r.column_name)})]})]})})},Te=`
  .custom-pagination .btn-outline-primary {
    color: #BEFF1D !important;
    border-color: #BEFF1D !important;
    background-color: transparent !important;
  }
  .custom-pagination .btn-outline-primary:hover {
    background-color: rgba(190, 255, 29, 0.1) !important;
    border-color: #BEFF1D !important;
    color: #BEFF1D !important;
  }
  .custom-pagination .btn-outline-primary:disabled {
    color: rgba(190, 255, 29, 0.3) !important;
    border-color: rgba(190, 255, 29, 0.3) !important;
  }

  /* Grid.js container needs max-height and scroll */
  .gridjs-container {
    max-height: calc(100vh - 300px) !important;
    overflow-y: auto !important;
    overflow-x: auto !important;
  }

  /* Remove overflow from wrapper */
  .gridjs-wrapper {
    overflow: visible !important;
  }

  /* Remove all table borders */
  .gridjs-table {
    border: none !important;
    border-collapse: collapse !important;
    border-spacing: 0 !important;
  }

  .gridjs-table thead {
    border: none !important;
  }

  .gridjs-table thead tr {
    border: none !important;
  }

  .gridjs-table th {
    border: none !important;
    border-left: none !important;
    border-right: none !important;
  }

  /* Table body cells with glassmorphic design */
  .gridjs-table td {
    background: rgba(26, 31, 44, 0.6) !important;
    border: 1px solid rgba(255, 255, 255, 0.05) !important;
  }

  /* Header row - glassmorphic style with sticky, NO gaps between cells */
  .gridjs-table thead th {
    position: sticky !important;
    top: 0 !important;
    z-index: 20 !important;
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%) !important;
    backdrop-filter: blur(2.5px) !important;
    padding: 12px !important;
    border: 0 !important;
    border-width: 0 !important;
    border-style: none !important;
    outline: none !important;
    box-shadow: none !important;
    margin: 0 !important;
  }

  /* Single unified box-shadow for entire header row */
  .gridjs-table thead tr {
    box-shadow: -1px 1px 2px 0 #000 inset, 0 0 25px 0 rgba(0, 0, 0, 0.25) !important;
  }

  /* Gap below header */
  .gridjs-table thead tr th {
    border-bottom: 16px solid transparent !important;
  }

  /* First header cell - rounded left corners */
  .gridjs-table thead th:first-child {
    border-top-left-radius: 32.5px !important;
    border-bottom-left-radius: 32.5px !important;
  }

  /* Last header cell - rounded right corners */
  .gridjs-table thead th:last-child {
    border-top-right-radius: 32.5px !important;
    border-bottom-right-radius: 32.5px !important;
  }

  /* Table body rows */
  .gridjs-table tbody tr {
    background: transparent !important;
  }

  /* First row - top corners rounded */
  .gridjs-table tbody tr:first-child td:first-child {
    border-top-left-radius: 32.5px !important;
  }

  .gridjs-table tbody tr:first-child td:last-child {
    border-top-right-radius: 32.5px !important;
  }

  /* Last row - bottom corners rounded */
  .gridjs-table tbody tr:last-child td:first-child {
    border-bottom-left-radius: 32.5px !important;
  }

  .gridjs-table tbody tr:last-child td:last-child {
    border-bottom-right-radius: 32.5px !important;
  }

  /* Mobile Responsive Styles */
  @media (max-width: 576px) {
    /* Hide floating buttons on mobile - they'll interfere with cards */
    .refresh-button-glassmorphism,
    .filter-button-glassmorphism,
    .clear-filter-button-glassmorphism,
    .export-button-glassmorphism {
      display: none !important;
    }

    /* Hide Grid table on mobile */
    .gridjs-wrapper {
      display: none !important;
    }

    /* Adjust pagination for mobile */
    .custom-pagination {
      flex-direction: column !important;
      gap: 12px;
      font-size: 0.85rem;
    }

    /* Card header margin - needs to be lower than fixed header */
    .card-header {
      margin-top: 130px !important;
    }
  }
`,Oe=()=>{const{t:p,i18n:S}=ie(),[_,v]=_e(),L=je(),D=u.useRef(null),{timeFilter:k,dateRange:V,clearTimeFilter:W}=Ve(),[r,w]=u.useState([]),[I,A]=u.useState([]),[H,U]=u.useState(!0),[a,q]=u.useState(null),[X,Y]=u.useState(!1),[ce,de]=u.useState(null),[K,me]=u.useState(typeof window<"u"?window.innerWidth<=768:!1),z=_.get("search")||"",F=_.get("hidden_columns")||"",pe=t=>{const e=new Date,c=new Date(e.getFullYear(),e.getMonth(),e.getDate());switch(t){case"today":return{start:c,end:e};case"yesterday":const l=new Date(c);l.setDate(l.getDate()-1);const d=new Date(c);return{start:l,end:d};case"this_week":const m=new Date(e);return m.setDate(m.getDate()-7),{start:m,end:e};case"last_week":const i=new Date(e);i.setDate(i.getDate()-7);const f=new Date(i);return f.setDate(f.getDate()-7),{start:f,end:i};case"this_month":const h=new Date(e);return h.setDate(h.getDate()-30),{start:h,end:e};case"last_month":const g=new Date(e);g.setDate(g.getDate()-30);const s=new Date(g);return s.setDate(s.getDate()-30),{start:s,end:g};case"this_year":const n=new Date(e);return n.setDate(n.getDate()-365),{start:n,end:e};case"all_time":default:return null}},ue=async()=>{try{const t=await ve();A(t)}catch(t){console.error("Error fetching columns:",t)}},Q=async()=>{var t;try{U(!0);const e={};if(k&&k!=="all_time")if(k==="custom"&&V)e.start_date=V.startDate,e.end_date=V.endDate,console.log("🔍 Fetching with custom dates:",e.start_date,"-",e.end_date);else{const m=pe(k);m&&(e.start_date=Math.floor(m.start.getTime()/1e3),e.end_date=Math.floor(m.end.getTime()/1e3),console.log("🔍 Fetching with quick filter dates:",e.start_date,"-",e.end_date))}const c=_.get("sort_by"),l=_.get("sort_order");c&&(e.sort_by=c,e.sort_order=l||"desc",console.log("🔄 Sorting by:",c,l)),console.log("📊 Fetching operators analytics with params:",e);const d=await De(e);console.log("📊 Received operators data:",d),console.log("   data.operators:",d.operators),console.log("   data.operators.length:",(t=d.operators)==null?void 0:t.length),w(d.operators||[])}catch(e){console.error("Error fetching operators analytics:",e)}finally{U(!1)}};u.useEffect(()=>{if(r.length>0&&F){const t=F.split(",").filter(Boolean),e={};e.operator_name=!0,e.total_calls=!0,r[0].metrics&&r[0].metrics.forEach(c=>{e[c.column_name]=!0}),t.forEach(c=>{e[c]=!1}),q({columnVisibility:e})}},[r,F]),u.useEffect(()=>{ue()},[]),u.useEffect(()=>{const t=()=>{me(window.innerWidth<=768)};return window.addEventListener("resize",t),()=>window.removeEventListener("resize",t)},[]),u.useEffect(()=>{Q()},[_]);const ge=u.useCallback(()=>{q(null),localStorage.removeItem("xanavi_global_time_filter"),localStorage.removeItem("xanavi_global_date_range"),v({})},[v]),he=t=>{de(t.currentTarget),Y(!X)},be=t=>{q(l=>({...l,...t}));const e=Object.entries(t.columnVisibility||{}).filter(([l,d])=>!d).map(([l,d])=>l).join(","),c=new URLSearchParams(_);e?c.set("hidden_columns",e):c.delete("hidden_columns"),v(c)},fe=async()=>{var t,e;try{const c=await Se(()=>import("./xlsx-B6sNpj_1.js"),[]),l=[],d=((t=a==null?void 0:a.columnVisibility)==null?void 0:t.operator_name)!==!1;d&&l.push("Operator");const m=((e=a==null?void 0:a.columnVisibility)==null?void 0:e.total_calls)!==!1;m&&l.push("Total Calls"),r.length>0&&r[0].metrics&&r[0].metrics.forEach(s=>{var x;((x=a==null?void 0:a.columnVisibility)==null?void 0:x[s.column_name])!==!1&&l.push(M(s,p,S.language))});const i=[l];r.forEach(s=>{const n=[];d&&n.push(s.operator_name),m&&n.push(s.total_calls),s.metrics.forEach(x=>{var j;((j=a==null?void 0:a.columnVisibility)==null?void 0:j[x.column_name])!==!1&&n.push(x.value)}),i.push(n)});const f=c.utils.book_new(),h=c.utils.aoa_to_sheet(i),g=l.map((s,n)=>n===0?{wch:25}:n===1?{wch:12}:{wch:20});h["!cols"]=g,c.utils.book_append_sheet(f,h,"Operators"),c.writeFile(f,`operators_export_${new Date().toISOString().split("T")[0]}.xlsx`)}catch(c){console.error("Error exporting operators:",c),alert("Failed to export operators. Please try again.")}},N=u.useMemo(()=>{if(!z.trim())return r;const t=z.toLowerCase();return r.filter(e=>e.operator_name.toLowerCase().includes(t))},[r,z]),J=u.useCallback(t=>{const e=new URLSearchParams;e.set("view","calls"),e.set("operator_id",t.operator_id),k&&k!=="all_time"&&e.set("time_filter",k),L(`/calls?${e.toString()}`)},[L,k]);u.useEffect(()=>{const t=D.current;if(!t||r.length===0)return;const e=c=>{var s;const l=c.target.closest("tr");if(!l||l.querySelector("th"))return;const d=l.parentElement;if(!d||d.tagName!=="TBODY")return;const m=l.querySelectorAll("td");if(m.length===0)return;if(!(((s=a==null?void 0:a.columnVisibility)==null?void 0:s.operator_name)!==!1)){console.warn("Cannot navigate to calls: operator name column is hidden");return}const h=m[0].textContent.trim(),g=N.find(n=>n.operator_name===h);g?J(g):console.error("Could not find operator:",h)};return t.addEventListener("click",e),()=>{t.removeEventListener("click",e)}},[r,N,J,a]);const ee=u.useCallback(()=>{var d,m;if(r.length===0)return[];const t=[];((d=a==null?void 0:a.columnVisibility)==null?void 0:d.operator_name)!==!1&&t.push({name:p("operators.name")||"Operator",width:"180px",formatter:i=>Z("div",{className:"cell-truncate",title:i,style:"font-weight: 600; color: #495057;"},i)}),((m=a==null?void 0:a.columnVisibility)==null?void 0:m.total_calls)!==!1&&t.push({name:p("operators.totalCalls")||"Total Calls",width:"120px",formatter:i=>{const f=i>=1e3?G(i):i;return Z("div",{className:"text-center",style:"font-weight: 500;"},f)}});const l=[];return r.length>0&&r[0].metrics&&r[0].metrics.forEach(i=>{var h;if(((h=a==null?void 0:a.columnVisibility)==null?void 0:h[i.column_name])!==!1){const g=S.language||"en";let s=i.summary_en;g.startsWith("ru")?s=i.summary_ru||i.summary_en:g.startsWith("uz")&&(s=i.summary_uz||i.summary_en),l.push({title:M(i,p,S.language),summary:s}),t.push({name:M(i,p,S.language),width:"150px",formatter:n=>{let x=n,b={};const j=t.find(C=>C.column_name===i.column_name);if(typeof n=="number"){if(j&&j.number_format){const C=j.number_format;C==="plain"&&Math.abs(n)>=1e3?x=G(n):x=Be(n,C)}else Math.abs(n)>=1e3?x=G(n):x=n.toFixed(1);b={fontWeight:"600",color:"#28a745"}}else if(typeof n=="string"&&n.includes("%")){const C=parseInt(n);b={fontWeight:"600",color:C>=80?"#28a745":C>=50?"#ffc107":"#dc3545"}}return Z("div",{className:"cell-truncate",title:x,style:Object.entries(b).map(([C,y])=>`${C}: ${y}`).join("; ")},x)}})}}),t.metricSummaries=l,t},[r,a,p,S.language]),te=u.useCallback(t=>{var m,i;const e=[],c={opening_score:10,discovery_score:25,presentation_score:30,objection_score:20,closing_score:15,total_score:100};return((m=a==null?void 0:a.columnVisibility)==null?void 0:m.operator_name)!==!1&&e.push(t.operator_name),((i=a==null?void 0:a.columnVisibility)==null?void 0:i.total_calls)!==!1&&e.push(t.total_calls),t.metrics.forEach(f=>{var g;if(((g=a==null?void 0:a.columnVisibility)==null?void 0:g[f.column_name])!==!1){let s=f.value;const n=c[f.column_name];if(n)s!=null&&s!=="-"&&(s=`${(parseFloat(s)/n*100).toFixed(0)}% (${parseFloat(s).toFixed(0)}/${n})`);else if(f.column_name==="total_score"){const x=["opening_score","discovery_score","presentation_score","objection_score","closing_score"];let b=0;t.metrics.forEach(y=>{x.includes(y.column_name)&&(b+=parseFloat(y.value)||0)}),s=b;const j=100;s=`${(b/j*100).toFixed(0)}% (${b.toFixed(0)}/${j})`}e.push(s)}}),e},[a]),P=u.useMemo(()=>{console.log("🔄 Computing gridData from operators:",N),console.log("   operatorsData.length:",r.length),console.log("   filteredOperators.length:",N.length);const t=N.map(te);return console.log("   gridData result:",t),t},[N,te,r]),B=u.useMemo(()=>ee(),[ee]),oe=u.useCallback(t=>{var c;if(console.log(`📍 getColumnName(${t})`),t===0)return"operator_name";if(t===1)return"total_calls";const e=r.length>0&&r[0].metrics?r[0].metrics.filter(l=>{var d;return((d=a==null?void 0:a.columnVisibility)==null?void 0:d[l.column_name])!==!1}):[];if(console.log("   Visible metrics:",e.map(l=>l.column_name)),t>=2&&t<2+e.length){const l=t-2,d=((c=e[l])==null?void 0:c.column_name)||"total_calls";return console.log(`   → Metric column [${l}]: "${d}"`),d}return console.log('   → Fallback: "total_calls"'),"total_calls"},[r,a]);return u.useEffect(()=>{let t=[],e=0;const c=5,l=()=>{var h,g;e++;const m=(h=D.current)==null?void 0:h.querySelector("table");if(!m){e<c&&setTimeout(l,200);return}const i=m.querySelectorAll("thead th");if(console.log("🔍 Sorting/Tooltip Debug:",{totalHeaders:i.length,headerTexts:Array.from(i).map(s=>s.textContent),summaries:((g=B.metricSummaries)==null?void 0:g.length)||0,attempts:e}),m.querySelectorAll("tbody tr").length===0&&e<c){console.log("⏳ No data rows yet, retrying..."),setTimeout(l,200);return}if(i.length===0&&e<c){console.log("⏳ No headers yet, retrying..."),setTimeout(l,200);return}i.forEach((s,n)=>{s.style.cursor="pointer",s.style.userSelect="none";const x=_.get("sort_by"),b=_.get("sort_order")||"desc",j=oe(n),C=s.querySelector(".sort-icon");C&&C.remove();const y=document.createElementNS("http://www.w3.org/2000/svg","svg");y.setAttribute("class","sort-icon"),y.setAttribute("width","9"),y.setAttribute("height","15"),y.setAttribute("viewBox","0 0 9 15"),y.setAttribute("fill","none"),y.style.marginLeft="0px",y.style.display="inline-block",y.style.verticalAlign="middle",y.style.flexShrink="0";const T=document.createElementNS("http://www.w3.org/2000/svg","path");T.setAttribute("d","M0.756964 8.70573H8.24304C8.91615 8.70573 9.25271 9.68161 8.77776 10.2506L5.03472 14.7344C4.73905 15.0885 4.26095 15.0885 3.96843 14.7344L0.222245 10.2506C-0.252712 9.68161 0.0838466 8.70573 0.756964 8.70573Z");const O=document.createElementNS("http://www.w3.org/2000/svg","path");O.setAttribute("d","M8.77776 4.74943L5.03472 0.265637C4.73905 -0.0885456 4.26095 -0.0885456 3.96843 0.265637L0.222245 4.74943C-0.252712 5.31839 0.0838466 6.29427 0.756964 6.29427H8.24304C8.91615 6.29427 9.25271 5.31839 8.77776 4.74943Z"),x===j?b==="asc"?(O.setAttribute("fill","#BEFF1D"),T.setAttribute("fill","rgba(255, 255, 255, 0.3)")):(O.setAttribute("fill","rgba(255, 255, 255, 0.3)"),T.setAttribute("fill","#BEFF1D")):(O.setAttribute("fill","rgba(255, 255, 255, 0.3)"),T.setAttribute("fill","rgba(255, 255, 255, 0.3)")),y.appendChild(O),y.appendChild(T),s.appendChild(y);const re=s._sortClickHandler;re&&s.removeEventListener("click",re);const ae=xe=>{console.log(`🖱️ CLICK detected on column ${n}`,xe.target);const R=oe(n);console.log(`🔄 Sorting column ${n}: "${R}"`);const se=new URLSearchParams(window.location.search),we=se.get("sort_by"),Ce=se.get("sort_order")||"desc",E=new URLSearchParams(window.location.search);we===R?Ce==="desc"?(console.log("  ↑ Switching to ASC"),E.set("sort_by",R),E.set("sort_order","asc")):(console.log("  ✕ Removing sort"),E.delete("sort_by"),E.delete("sort_order")):(console.log("  ↓ Starting with DESC"),E.set("sort_by",R),E.set("sort_order","desc")),v(E)};s._sortClickHandler=ae,s.addEventListener("click",ae)}),B.metricSummaries&&(B.metricSummaries.forEach((n,x)=>{const b=i[2+x];if(b&&n.summary)if(t.find(C=>C._element===b))b.setAttribute("title",n.summary);else{b.setAttribute("data-bs-toggle","tooltip"),b.setAttribute("data-bs-placement","top"),b.setAttribute("title",n.summary),b.style.borderBottom="1px dotted #999";const C=new Ne(b,{trigger:"hover focus",delay:{show:200,hide:100}});t.push(C)}}),console.log("✅ Initialized",t.length,"tooltips")),console.log("✅ Attached sort handlers to",i.length,"column headers")},d=setTimeout(l,300);return()=>{var i;clearTimeout(d),t.forEach(f=>f.dispose());const m=(i=D.current)==null?void 0:i.querySelector("table");m&&m.querySelectorAll("thead th").forEach(h=>{const g=h._sortClickHandler;g&&(h.removeEventListener("click",g),delete h._sortClickHandler)})}},[P,B]),H?o.jsx($,{children:o.jsx(ne,{children:o.jsxs("div",{className:"text-center py-4",children:[o.jsx("div",{className:"spinner-border text-primary",role:"status",children:o.jsx("span",{className:"visually-hidden",children:p("common.loading")||"Loading..."})}),o.jsx("p",{className:"mt-2 text-muted",children:p("operators.loading")||"Loading operators..."})]})})}):o.jsxs(o.Fragment,{children:[o.jsx("style",{children:Te}),o.jsx("button",{className:"refresh-button-glassmorphism",onClick:()=>Q(),title:p("common.refresh")||"Refresh",style:{position:"fixed",top:"85px",left:"170px",zIndex:1040,width:"65px",height:"65px",borderRadius:"50%",background:"linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)",border:"1px solid rgba(255, 255, 255, 0.08)",color:"rgba(255, 255, 255, 0.8)",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",backdropFilter:"blur(7.5px)",WebkitBackdropFilter:"blur(7.5px)",boxShadow:"-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)"},children:o.jsx("svg",{xmlns:"http://www.w3.org/2000/svg",width:"25",height:"26",viewBox:"0 0 25 26",fill:"none",children:o.jsx("path",{d:"M23.4466 16.45C21.9815 21.1155 17.623 24.5 12.4733 24.5C7.3236 24.5 2.9651 21.1155 1.5 16.45V23.35M23.4466 2.65V9.55C21.9815 4.88445 17.623 1.5 12.4733 1.5C7.3236 1.5 2.9651 4.88445 1.5 9.55",stroke:"white",strokeWidth:"3",strokeLinecap:"round",strokeLinejoin:"round"})})}),o.jsxs("button",{className:"filter-button-glassmorphism",onClick:he,title:p("common.filter")||"Filter",style:{position:"fixed",top:"85px",left:"250px",zIndex:1040,height:"65px",minWidth:"160px",padding:"0 24px",borderRadius:"50px",background:"linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)",border:"1px solid rgba(255, 255, 255, 0.08)",color:"#787B84",display:"flex",alignItems:"center",justifyContent:"center",gap:"12px",cursor:"pointer",backdropFilter:"blur(7.5px)",WebkitBackdropFilter:"blur(7.5px)",boxShadow:"-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)",fontSize:"16px",fontWeight:"600"},children:[o.jsx("svg",{xmlns:"http://www.w3.org/2000/svg",width:"31",height:"16",viewBox:"0 0 31 16",fill:"none",children:o.jsx("path",{fillRule:"evenodd",clipRule:"evenodd",d:"M0 1.37778C0 1.01237 0.181448 0.661925 0.504427 0.403542C0.827406 0.145159 1.26546 0 1.72222 0H29.2778C29.7345 0 30.1726 0.145159 30.4956 0.403542C30.8186 0.661925 31 1.01237 31 1.37778C31 1.74319 30.8186 2.09363 30.4956 2.35201C30.1726 2.6104 29.7345 2.75556 29.2778 2.75556H1.72222C1.26546 2.75556 0.827406 2.6104 0.504427 2.35201C0.181448 2.09363 0 1.74319 0 1.37778ZM3.44444 7.57778C3.44444 7.21237 3.62589 6.86193 3.94887 6.60354C4.27185 6.34516 4.7099 6.2 5.16667 6.2H25.8333C26.2901 6.2 26.7281 6.34516 27.0511 6.60354C27.3741 6.86193 27.5556 7.21237 27.5556 7.57778C27.5556 7.94319 27.3741 8.29363 27.0511 8.55201C26.7281 8.8104 26.2901 8.95556 25.8333 8.95556H5.16667C4.7099 8.95556 4.27185 8.8104 3.94887 8.55201C3.62589 8.29363 3.44444 7.94319 3.44444 7.57778ZM8.61111 13.7778C8.61111 13.4124 8.79256 13.0619 9.11554 12.8035C9.43852 12.5452 9.87657 12.4 10.3333 12.4H20.6667C21.1234 12.4 21.5615 12.5452 21.8845 12.8035C22.2074 13.0619 22.3889 13.4124 22.3889 13.7778C22.3889 14.1432 22.2074 14.4936 21.8845 14.752C21.5615 15.0104 21.1234 15.1556 20.6667 15.1556H10.3333C9.87657 15.1556 9.43852 15.0104 9.11554 14.752C8.79256 14.4936 8.61111 14.1432 8.61111 13.7778Z",fill:"#787B84"})}),o.jsx("span",{children:p("common.filter")||"ФИЛЬТР"}),o.jsx("svg",{width:"12",height:"8",viewBox:"0 0 12 8",fill:"none",children:o.jsx("path",{d:"M1 1.5L6 6.5L11 1.5",stroke:"#787B84",strokeWidth:"2",strokeLinecap:"round",strokeLinejoin:"round"})})]}),(()=>{const t=Array.from(_.keys());return t.length>0&&!(t.length===1&&t[0]==="page"&&_.get("page")==="1")})()&&o.jsx("button",{className:"clear-filter-button-glassmorphism",onClick:ge,title:p("filters.clearFilters")||"Clear filters",style:{position:"fixed",top:"85px",right:"200px",zIndex:1040,width:"65px",height:"65px",borderRadius:"50%",background:"linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)",border:"1px solid rgba(255, 255, 255, 0.08)",color:"rgba(255, 255, 255, 0.8)",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",backdropFilter:"blur(7.5px)",WebkitBackdropFilter:"blur(7.5px)",boxShadow:"-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)"},children:o.jsx("svg",{xmlns:"http://www.w3.org/2000/svg",width:"22",height:"24",viewBox:"0 0 22 24",fill:"none",children:o.jsx("path",{d:"M20.2618 3.57562C20.5779 3.57562 20.8811 3.70119 21.1046 3.92471C21.3281 4.14823 21.4537 4.45138 21.4537 4.76749C21.4537 5.08359 21.3281 5.38675 21.1046 5.61027C20.8811 5.83379 20.5779 5.95936 20.2618 5.95936H19.07L19.0664 6.04398L17.9544 21.6229C17.9116 22.2243 17.6424 22.7872 17.2012 23.1981C16.76 23.609 16.1795 23.8375 15.5766 23.8374H5.87593C5.27301 23.8375 4.69248 23.609 4.25127 23.1981C3.81006 22.7872 3.54095 22.2243 3.49814 21.6229L2.38613 6.04517L2.38374 5.95936H1.19187C0.875768 5.95936 0.57261 5.83379 0.349091 5.61027C0.125572 5.38675 0 5.08359 0 4.76749C0 4.45138 0.125572 4.14823 0.349091 3.92471C0.57261 3.70119 0.875768 3.57562 1.19187 3.57562H20.2618ZM13.1106 0C13.4267 0 13.7299 0.125572 13.9534 0.349091C14.1769 0.57261 14.3025 0.875768 14.3025 1.19187C14.3025 1.50798 14.1769 1.81113 13.9534 2.03465C13.7299 2.25817 13.4267 2.38374 13.1106 2.38374H8.3431C8.027 2.38374 7.72384 2.25817 7.50032 2.03465C7.2768 1.81113 7.15123 1.50798 7.15123 1.19187C7.15123 0.875768 7.2768 0.57261 7.50032 0.349091C7.72384 0.125572 8.027 0 8.3431 0H13.1106Z",fill:"white"})})}),o.jsx("button",{className:"export-button-glassmorphism",onClick:fe,title:p("common.export"),style:{position:"fixed",top:"85px",right:"120px",zIndex:1040,width:"65px",height:"65px",borderRadius:"50%",background:"linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)",border:"1px solid rgba(255, 255, 255, 0.08)",color:"rgba(255, 255, 255, 0.8)",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",backdropFilter:"blur(7.5px)",WebkitBackdropFilter:"blur(7.5px)",boxShadow:"-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)"},children:o.jsxs("svg",{width:"24",height:"24",viewBox:"71 63 18 26",fill:"none",xmlns:"http://www.w3.org/2000/svg",children:[o.jsx("path",{d:"M71 87.1914C71 86.8267 71.145 86.477 71.403 86.2191C71.661 85.9613 72.011 85.8164 72.3759 85.8164H87.969C88.3339 85.8164 88.6838 85.9613 88.9418 86.2191C89.1999 86.477 89.3448 86.8267 89.3448 87.1914C89.3448 87.5561 89.1999 87.9058 88.9418 88.1637C88.6838 88.4215 88.3339 88.5664 87.969 88.5664H72.3759C72.011 88.5664 71.661 88.4215 71.403 88.1637C71.145 87.9058 71 87.5561 71 87.1914Z",fill:"white"}),o.jsx("path",{d:"M73.2729 77.3453C73.1377 77.2194 73.0293 77.0676 72.9541 76.8989C72.8789 76.7303 72.8384 76.5482 72.8352 76.3636C72.8319 76.1789 72.8659 75.9956 72.9351 75.8243C73.0043 75.6531 73.1073 75.4976 73.2379 75.367C73.3686 75.2365 73.5242 75.1335 73.6955 75.0644C73.8669 74.9952 74.0504 74.9613 74.2351 74.9645C74.4198 74.9678 74.602 75.0082 74.7708 75.0833C74.9396 75.1585 75.0915 75.2668 75.2174 75.4019L79.29 79.4719V65.3736C79.29 65.0089 79.4349 64.6592 79.6929 64.4013C79.951 64.1435 80.3009 63.9986 80.6658 63.9986C81.0307 63.9986 81.3807 64.1435 81.6387 64.4013C81.8967 64.6592 82.0417 65.0089 82.0417 65.3736V79.4719L86.1142 75.4019C86.2402 75.2668 86.3921 75.1585 86.5609 75.0833C86.7296 75.0082 86.9118 74.9678 87.0966 74.9645C87.2813 74.9613 87.4648 74.9952 87.6361 75.0644C87.8074 75.1335 87.9631 75.2365 88.0937 75.367C88.2244 75.4976 88.3274 75.6531 88.3966 75.8243C88.4658 75.9956 88.4997 76.1789 88.4965 76.3636C88.4932 76.5482 88.4528 76.7303 88.3776 76.8989C88.3024 77.0676 88.194 77.2194 88.0588 77.3453L81.6381 83.7619C81.3801 84.0194 81.0304 84.1641 80.6658 84.1641C80.3012 84.1641 79.9515 84.0194 79.6936 83.7619L73.2729 77.3453Z",fill:"white"})]})}),o.jsxs($,{style:{marginTop:"60px",marginBottom:"0",background:"transparent",border:"none",boxShadow:"none"},children:[o.jsx(Le,{style:{background:"transparent",border:"none",padding:"0",marginBottom:"0",marginTop:K?"320px":"80px"},children:o.jsxs("p",{className:"text-muted mb-0",children:[p("operators.total"),": ",r.length," ",p("operators.operators")]})}),o.jsxs(ne,{ref:D,style:{background:"transparent",padding:"0",marginBottom:"0"},children:[console.log("🎨 Operators render check:",{operatorsDataLength:r.length,gridDataLength:P.length,gridColumnsLength:B.length}),r.length>0?o.jsx(o.Fragment,{children:K?o.jsx("div",{className:"operators-mobile-view",style:{marginBottom:"0",paddingBottom:"0"},children:N.map(t=>o.jsx(Ae,{operator:t,activeFilters:a},t.operator_name))}):o.jsx("div",{style:{marginBottom:"0",paddingBottom:"0"},children:o.jsx(ke,{columns:B,data:P,pagination:!1,search:!1,sort:!1,fixedHeader:!1,className:{table:"table table-hover"}},`${S.language}-${r.length}-${F}`)})}):o.jsx("div",{className:"text-center py-4",children:o.jsx("p",{className:"text-muted",children:p("operators.noData")||"No operators data available"})})]})]}),o.jsx(Ee,{show:X,onClose:()=>Y(!1),anchorEl:ce,columns:r.length>0&&r[0].metrics?r[0].metrics:[],onApplyFilter:be,initialColumnVisibility:a==null?void 0:a.columnVisibility}),o.jsx("style",{children:`
        .gridjs-table tbody tr {
          cursor: pointer;
          transition: background-color 0.2s ease;
        }
        .gridjs-table tbody tr:hover {
          background-color: rgba(0, 123, 255, 0.05);
        }
        .gridjs-table td {
          padding: 4px 10px !important;
          text-align: left !important;
          vertical-align: middle !important;
          height: 38px !important;
          max-height: 38px !important;
        }
        .gridjs-table th {
          padding: 6px 10px !important;
          text-align: left !important;
        }
        .gridjs-table .text-center {
          text-align: center !important;
        }
        .cell-truncate {
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
          text-overflow: ellipsis;
          line-height: 1.4em;
          max-height: 2.8em;
          word-break: break-word;
        }
      `})]})},Ge=()=>o.jsx(Oe,{});export{Ge as default};
