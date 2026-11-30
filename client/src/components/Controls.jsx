import { useId } from "react";
import {
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControl,
  FormHelperText,
  InputLabel,
  Select,
  Slide,
  Snackbar,
} from "@mui/material";

export function ChoiceField({
  label,
  value,
  onChange,
  options,
  helper,
  error,
  ...props
}) {
  const id = useId();
  const note = error || helper;
  return (
    <FormControl error={Boolean(error)} size="small" {...props}>
      {/* A native select always shows an option, so the label stays raised
          (otherwise an empty-value option like "Everyone" sits under it). */}
      <InputLabel htmlFor={id} shrink>
        {label}
      </InputLabel>
      <Select
        native
        notched
        label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputProps={{
          id,
          "aria-describedby": note ? id + "-hint" : undefined,
          "aria-invalid": Boolean(error),
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
      {note && <FormHelperText id={id + "-hint"}>{note}</FormHelperText>}
    </FormControl>
  );
}
export function StatusChip({ label, color = "default" }) {
  return <Chip size="small" label={label} color={color} variant="outlined" />;
}
export function ConfirmDialog({
  open,
  title,
  detail,
  action,
  onCancel,
  onConfirm,
}) {
  const id = useId();
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      aria-labelledby={id}
      aria-describedby={id + "-detail"}
    >
      <DialogTitle id={id}>{title}</DialogTitle>
      <DialogContent>
        <DialogContentText id={id + "-detail"}>{detail}</DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button autoFocus onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="contained" onClick={onConfirm}>
          {action}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
export function Feedback({ notice, onClose }) {
  return (
    <Snackbar
      className="school-snackbar"
      key={notice?.message}
      open={Boolean(notice)}
      message={notice?.message}
      autoHideDuration={notice?.undo ? null : 5000}
      slots={{ transition: Slide }}
      slotProps={{ transition: { direction: "up" } }}
      onClose={(_, reason) => {
        if (reason !== "clickaway") onClose();
      }}
      action={
        <>
          {notice?.undo && (
            <Button color="inherit" onClick={notice.undo}>
              Undo
            </Button>
          )}
          <Button color="inherit" onClick={onClose}>
            Dismiss
          </Button>
        </>
      }
    />
  );
}
export function EmptyState({ icon: Icon, title, children }) {
  return (
    <div className="empty-state">
      <span className="tile-icon">
        <Icon aria-hidden="true" />
      </span>
      <div>
        {title && <h2>{title}</h2>}
        <p>{children}</p>
      </div>
    </div>
  );
}
