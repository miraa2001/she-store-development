import { CircleHelp } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { previewRoute } from "../../lib/previewRoute";

export default function HelpLink({ role }) {
  const { pathname, search } = useLocation();
  if (role !== "rahaf") return null;
  return <Link to={previewRoute("/help", search)} state={{ from: pathname + search }}
    title="مركز المساعدة" aria-label="مركز المساعدة"
    style={{display:"inline-grid",placeItems:"center",width:40,height:40,flexShrink:0,color:"#57204d",background:"#fff",borderRadius:"50%",border:"1px solid #e5d8e4",padding:0}}>
    <CircleHelp size={24} strokeWidth={2} />
  </Link>;
}
