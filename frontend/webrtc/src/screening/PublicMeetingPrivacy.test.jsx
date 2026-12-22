import {render,screen,fireEvent,waitFor} from "@testing-library/react";
import {PublicMeetingTranscript} from "../live/PublicMeetingTranscript";
import {PublicMeetingHistory} from "./PublicMeetingHistory";

test("retention requires the complete shared revision and shows both speakers' lines",()=>{
  const review={scope:{optedIn:true,transcriptRevision:2,sharedLines:[{segmentId:"one",text:"First confirmed line."}]},
    eligible:true,drafts:[],shared:[],keep:jest.fn(),ask:jest.fn()};
  const {rerender}=render(<PublicMeetingTranscript review={review} id="drawer" close={()=>{}}/>);
  expect(screen.getByRole("button",{name:"Keep confirmed lines"})).toBeDisabled();
  rerender(<PublicMeetingTranscript review={{...review,scope:{...review.scope,sharedLines:[
    {segmentId:"one",text:"First confirmed line."},{segmentId:"two",text:"Second confirmed line."}
  ]}}} id="drawer" close={()=>{}}/>);
  expect(screen.getByText("Second confirmed line.")).toBeVisible();
  expect(screen.getByRole("button",{name:"Keep confirmed lines"})).toBeEnabled();
});

test("older retained meetings can be selected and withdrawn",async()=>{
  const client={history:async()=>({recaps:[
    {roomId:"new",lines:[{segmentId:"a",text:"New line"}]},
    {roomId:"old",lines:[{segmentId:"b",text:"Old line"}]}
  ]}),revoke:jest.fn().mockResolvedValue(null)};
  render(<PublicMeetingHistory client={client}/>);
  await screen.findByText("New line");
  fireEvent.change(screen.getByLabelText("Saved meeting"),{target:{value:"old"}});
  expect(screen.getByText("Old line")).toBeVisible();
  fireEvent.click(screen.getByRole("button",{name:"Remove saved recap"}));
  fireEvent.click(screen.getByRole("button",{name:"Remove for both"}));
  await waitFor(()=>expect(client.revoke).toHaveBeenCalledWith(expect.objectContaining({roomId:"old"}),expect.any(AbortSignal)));
  await waitFor(()=>expect(screen.queryByText("Old line")).not.toBeInTheDocument());
});

test("a saved recap links to its private draft, and a fresh hang-up retries until the saved lines appear",async()=>{
  const {MemoryRouter}=require("react-router-dom");
  const history=jest.fn().mockResolvedValueOnce({recaps:[]}).mockResolvedValue({recaps:[{roomId:"room-9",epoch:"epoch-9",lines:[{segmentId:"a",text:"Kept line"}]}]});
  render(<MemoryRouter><PublicMeetingHistory client={{history,recapDrafts:true}} waitForSaved/></MemoryRouter>);
  expect(await screen.findByText("Kept line",{},{timeout:4000})).toBeVisible();
  expect(history).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("link",{name:"Review draft recap"})).toHaveAttribute("href","/screening/recap/room-9?epoch=epoch-9");
});
