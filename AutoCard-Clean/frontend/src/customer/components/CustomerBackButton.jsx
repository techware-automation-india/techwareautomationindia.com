import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

const CustomerBackButton = () => (
  <Link
    to="/customer"
    className="p-2.5 rounded-xl border border-border bg-background hover:bg-secondary text-muted-foreground hover:text-foreground transition-all shrink-0 cursor-pointer shadow-xs"
    aria-label="Back to Dashboard"
    title="Back to Dashboard"
  >
    <ArrowLeft className="h-5 w-5" />
  </Link>
);

export default CustomerBackButton;
