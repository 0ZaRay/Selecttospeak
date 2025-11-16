import {expect} from 'chai';
import {buildDeck, CARD_RULES, validateConfiguration, derivePacksForPlayers} from '../../src/tock/rules.js';

describe('Rules helpers',()=>{
  it('buildDeck respects joker inclusion and pack scaling',()=>{
    const deck = buildDeck({packs:2, includeJokers:true, jokersPerPack:2});
    const ranks = deck.map(card=>card.rank);
    expect(deck).to.have.length(2*(52+2));
    expect(ranks.filter(r=>r==='JOKER')).to.have.length(4);
  });

  it('CARD_RULES covers all ranks',()=>{
    const ranks = ['A','2','3','4','5','6','7','8','9','10','J','Q','K','JOKER'];
    ranks.forEach(rank=>expect(CARD_RULES).to.have.property(rank));
  });

  it('validateConfiguration enforces sufficient cards',()=>{
    expect(()=>validateConfiguration({players:6,handsize:10,packs:1,includeJokers:true,jokersPerPack:2})).to.throw();
    expect(()=>validateConfiguration({players:4,handsize:5,packs:2,includeJokers:true,jokersPerPack:2})).not.to.throw();
  });

  it('derivePacksForPlayers follows recommendations',()=>{
    expect(derivePacksForPlayers(4)).to.equal(1);
    expect(derivePacksForPlayers(6)).to.equal(2);
    expect(derivePacksForPlayers(8)).to.equal(3);
    expect(derivePacksForPlayers(12)).to.equal(4);
  });
});
