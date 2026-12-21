import {vi,it,expect,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {CoverStory,NewsTopics,PersonaliseNews} from './NewsDesk';
vi.mock('@/components/Watch',()=>({WatchButton:({onSaved}:{onSaved:()=>void})=><button onClick={onSaved}>setup</button>,useWatch:()=>({accountKey:'test-watch',ready:true,configured:false})}));
afterEach(() => {
   cleanup();
   localStorage.removeItem("test-watch:intro");
});

it('offers the front page filters',()=>{
  const select=vi.fn();
  render(<NewsTopics active="all" choose={select} previous={0}/>);
  for(const [label,key] of [['My areas','areas'],['Cyberattacks','attacks'],['For you','mine'],['GNSS & AIS','navigation'],['Read later','later']] as const){
    fireEvent.click(screen.getByRole('button',{name:label}));
    expect(select).toHaveBeenLastCalledWith(key);
  }
});
it.each([true, false])('opens the article from the headline and keeps other actions independent (lead=%s)',(lead)=>{
  const preview=vi.fn(),toggle=vi.fn(),read=vi.fn();
  render(<CoverStory lead={lead} idx={0} focused title="Maritime test" summary="A short report. Another sentence. Hidden here." photo="https://example.test/cover.jpg"
  parts={['1.1.1']} source="Test" date="15 Dec" depth="Summary only" area="Baltic Sea" saved={false} enabled toggle={toggle} preview={preview} read={read}
  details={null} tools={null} onShip={null} status="Monitor" urgent={false} unread/>);
  fireEvent.click(screen.getByRole('button',{name:'Maritime test'}));
  expect(read).toHaveBeenCalledOnce();
  expect(preview).not.toHaveBeenCalled();
  if (lead) {
    fireEvent.click(screen.getByRole('button',{name:'Quick view'}));
    expect(preview).toHaveBeenCalledOnce();
  }
  fireEvent.click(screen.getByRole('button',{name:'Read later'}));
  expect(toggle).toHaveBeenCalledOnce();
  expect(read).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button',{name:'Read more'}));
  expect(read).toHaveBeenCalledTimes(2);
  expect(preview).toHaveBeenCalledTimes(lead ? 1 : 0);
  expect(screen.queryByText(/Hidden here/)).toBeNull();
  const img=document.querySelector('img')!;
  fireEvent.error(img);
  expect(document.querySelector('img')).toBeNull();
  expect(document.querySelector('.desk-visual svg')).not.toBeNull();
});
it('respects dismissal',()=>{
  const action=vi.fn();
  render(<PersonaliseNews showMine={action}/>);
  fireEvent.click(screen.getByRole('button',{name:'Not now'}));
  cleanup();
  render(<PersonaliseNews showMine={action}/>);
  expect(screen.queryByText('setup')).toBeNull();

});
