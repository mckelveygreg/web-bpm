import { Badge, BottomNavigationAction, type BottomNavigationActionProps } from "@mui/material";
import GraphicEqIcon from "@mui/icons-material/GraphicEq";
import { useCurrentSession } from "../session-context";

/** The Live tab button, which shows from any tab that a session is running. */
export default function LiveTab(props: BottomNavigationActionProps) {
  const { isActive } = useCurrentSession();

  return (
    <BottomNavigationAction
      {...props}
      label={isActive ? "Live · running" : "Live"}
      icon={
        <Badge color="error" variant="dot" invisible={!isActive}>
          <GraphicEqIcon />
        </Badge>
      }
    />
  );
}
