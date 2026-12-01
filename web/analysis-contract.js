/* Source-bound mathematical contracts, shared by the confirmation dialog and canvas. */
(function(){
  const roles={definition:'Definition',premise:'Given premise',target:'Proof target',guidance:'Proof guidance'};
  const glyph={'<=':'≤','>=':'≥','=':'=','<':'<','>':'>'};
  const comparison=g=>g.left+' '+glyph[g.op]+' '+g.right;
  function formula(c){
    if(c.role==='guidance')return c.expression;
    const scope=c.guards.map(comparison).join(' ∧ ');
    const bind=c.binders.map(b=>(b.quantifier==='exists'?'∃':'∀')+' '+b.name+' : '+b.sort).join(', ');
    return (bind?bind+',\n':'')+(scope?scope+(c.binders.at(-1)?.quantifier==='exists'?' ∧ ':' ⇒ '):'')+c.expression;
  }
  // Only compare simple antecedents with identical operand names. A strict
  // inequality inside a conclusion, disjunction or case split is not a restriction.
  function antecedents(term){
    if(!term||/\(\*|\blet\b|\bmatch\b|<->/.test(term))return [];
    const text=term.replace(/^(?:\s*forall\s+[\w\s:()']+,)+/,'');
    let level=0,from=0;
    const result=[];
    for(let i=0;i<text.length-1;i++){
      if(text[i]==='(')level++;
      if(text[i]===')')level--;
      if(level!==0||text.slice(i,i+2)!=='->')continue;
      const part=text.slice(from,i).trim().replace(/^\(([^()]*)\)$/,'$1');
      for(const chunk of part.split('/\\')){
        const m=chunk.trim().match(/^([\w']+)\s*(<=|>=|<|>|=)\s*([\w']+)$/);
        if(m)result.push({left:m[1],op:m[2],right:m[3]});
      }
      from=i+2;i++;
    }
    return result;
  }
  function increasing(g){
    return g.op.startsWith('>')?{left:g.right,right:g.left,op:g.op==='>'?'<':'<='}:g;
  }
  function narrowed(expected,actual){
    const restrictions=actual.map(increasing);
    return expected.map(increasing).filter(g=>g.op==='<='&&restrictions.some(r=>r.op==='<'&&r.left===g.left&&r.right===g.right));
  }
  function contextWarnings(items){
    const messages=new Set();
    for(const item of items){
      const targets=(item.clauses||[]).filter(c=>c.role==='target');
      if(!targets.length)continue;
      const clauses=items.filter(row=>!row.targets?.length||row.targets.includes(item.id)||row.id===item.id).flatMap(row=>row.clauses||[]);
      const given=clauses.filter(c=>c.role==='premise').flatMap(c=>c.guards);
      const lengths=[];
      for(const clause of clauses){
        const equations=clause.guards.filter(g=>g.op==='=').map(g=>g.left+' = '+g.right);
        if(clause.role==='definition')equations.push(clause.expression);
        for(const equation of equations){
          const m=equation.trim().match(/^(\w+)\s*:?=\s*(\w+)\s*[-−]\s*(\w+)$/);
          if(m)lengths.push({name:m[1],end:m[2],start:m[3]});
        }
      }
      const strict=given.map(increasing);
      for(const l of lengths)if(strict.some(g=>g.left==='0'&&g.op==='<'&&g.right===l.name))given.push({left:l.start,op:'<',right:l.end});
      for(const target of targets)for(const g of narrowed(target.guards,given)){
        messages.add(target.title+' · A given premise excludes '+g.left+' = '+g.right+'. This boundary needs separate evidence.');
      }
    }
    return [...messages];
  }
  function render(row,esc){
    if(!row.clauses?.length){
      const s=row.statement;
      return '<small>'+esc(row.role)+'</small><p>'+esc(s?[s.quantifier,s.subject,s.relation,s.object].filter(Boolean).join(' '):row.source)+'</p>'+
        (s?.condition?'<p>Applies when '+esc(s.condition)+'</p>':'')+(s?.issue?'<p>'+esc(s.issue)+'</p>':'');
    }
    return row.clauses.map(c=>'<section class="ir-clause"><small>'+esc(roles[c.role])+'</small><strong>'+esc(c.title)+'</strong>'+
      (c.role==='guidance'?'<p>'+esc(c.expression)+'</p>':'<pre>'+esc(formula(c))+'</pre>')+
      (c.missing.length?'<p class="ir-binding">Definition needed · '+esc(c.missing.join(', '))+'</p>':'')+'</section>').join('');
  }
  const api={roles,formula,render,narrowed,antecedents,contextWarnings};
  if(typeof module!=='undefined')module.exports=api;
  if(typeof window!=='undefined')window.AnalysisContract=api;
})();
