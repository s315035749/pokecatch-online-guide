// The source of a last-clear histogram does not change when the loot table changes.
export function publicProfile(data) {
  const {revision,version,loanTiming,repricing}=data
  if (repricing || revision?.startsWith('ug-reprice-')) {
    if (repricing?.kind!=='fixed-clears-v1' || repricing.battleRevision!=='ug351-clock-13b99c78777660d5' ||
        version!=='0.6.35' || loanTiming?.version!=='0.6.351' ||
        repricing.loot?.version!=='0.6.40' || repricing.loot.build!=='4e68b45bee' ||
        repricing.loot.sha256!=='279cf4daccc126b521cc522d9eab0b46a28fc6f61db3fe986e8ccc383f02138b' ||
        !/^[a-f0-9]{64}$/.test(repricing.digest) ||
        revision!=='ug-reprice-'+repricing.digest.slice(0,16)) throw Error('PUBLIC_PRICE_MISMATCH')
  }
  return {battle:version,clock:loanTiming?.version,loot:repricing?.loot.version??version,conditional:!!repricing}
}

// A borrowed template is bound separately by tripOf. The colour lock is
// additional to the actual owned ID and survives collecting a trip.
export function ownedLocks(data,trip) {
  const locks=[]
  let form=false
  for(const [i,code] of trip.ids.entries()) {
    const id=Math.abs(code)
    if(id===493 || id>=49301&&id<=49317) {
      if(form || i===trip.guest) throw Error('PUBLIC_ARCEUS_TEAM')
      form=true
      locks.push('arceus-colour:'+(code>0?'shiny':'normal'))
    }
    if(i!==trip.guest) locks.push(data.members[code].uid)
  }
  return locks
}
