import { Box, Column, Row, Text } from "@expo/ui/jetpack-compose";
import {
  background,
  clip,
  fillMaxSize,
  fillMaxWidth,
  height,
  openURL,
  paddingAll,
  Shapes,
  weight,
} from "@expo/ui/jetpack-compose/modifiers";
import { createWidget } from "expo-widgets";

const BG = "#17191E";
const TEXT = "#F4F5F7";
const MUTED = "#9BA1AC";
const ACCENT = "#7D97FF";
const ON_ACCENT = "#0C0D10";

export type TodayWidgetProps = {
  sleep: string;
  water: string;
  learning: string;
  next: string;
  progress: string;
};

function CheckInButton() {
  return (
    <Box
      modifiers={[
        fillMaxWidth(),
        height(44),
        background(ACCENT),
        clip(Shapes.RoundedCorner(16)),
        openURL("personalos://checkin"),
      ]}
      contentAlignment="center"
    >
      <Text style={{ fontSize: 14, fontWeight: "700" }} color={ON_ACCENT}>
        + Check-in
      </Text>
    </Box>
  );
}

function MetricCell({ label, value }: { label: string; value: string }) {
  return (
    <Column modifiers={[weight(1)]}>
      <Text
        style={{ fontSize: 12 }}
        color={MUTED}
        maxLines={1}
        overflow="ellipsis"
      >
        {label}
      </Text>
      <Text
        style={{ fontSize: 28, fontWeight: "700" }}
        color={TEXT}
        maxLines={1}
        overflow="ellipsis"
      >
        {value}
      </Text>
    </Column>
  );
}

/** Große Kachel (4x2): Schlaf, Wasser, Lernen + Check-in-Button. */
function TodayWidget(props: TodayWidgetProps) {
  "widget";
  return (
    <Column
      modifiers={[
        fillMaxSize(),
        background(BG),
        clip(Shapes.RoundedCorner(24)),
        paddingAll(16),
      ]}
      verticalArrangement="spaceBetween"
    >
      <Row horizontalArrangement="spaceBetween" modifiers={[fillMaxWidth()]}>
        <Text style={{ fontSize: 12, fontWeight: "600" }} color={MUTED}>
          P E R S O N A L O S
        </Text>
        <Text
          style={{ fontSize: 12 }}
          color={MUTED}
          maxLines={1}
          overflow="ellipsis"
        >
          {props.progress}
        </Text>
      </Row>
      <Row horizontalArrangement="spaceBetween" modifiers={[fillMaxWidth()]}>
        <MetricCell label="Schlaf" value={props.sleep} />
        <MetricCell label="Wasser" value={props.water} />
        <MetricCell label="Lernen" value={props.learning} />
      </Row>
      <CheckInButton />
    </Column>
  );
}

/** Kleine Kachel (2x2): Schlaf + Check-in-Button. */
function TodaySmallWidget(props: TodayWidgetProps) {
  "widget";
  return (
    <Column
      modifiers={[
        fillMaxSize(),
        background(BG),
        clip(Shapes.RoundedCorner(24)),
        paddingAll(16),
      ]}
      verticalArrangement="spaceBetween"
    >
      <Column>
        <Text style={{ fontSize: 12 }} color={MUTED} maxLines={1}>
          Schlaf
        </Text>
        <Text
          style={{ fontSize: 30, fontWeight: "700" }}
          color={TEXT}
          maxLines={1}
          overflow="ellipsis"
        >
          {props.sleep}
        </Text>
      </Column>
      <CheckInButton />
    </Column>
  );
}

export const TodayWidgetDefinition = createWidget<TodayWidgetProps>(
  "TodayWidget",
  TodayWidget,
  { sleep: "—", water: "—", learning: "—", next: "", progress: "" },
);

export const TodaySmallWidgetDefinition = createWidget<TodayWidgetProps>(
  "TodaySmallWidget",
  TodaySmallWidget,
  { sleep: "—", water: "—", learning: "—", next: "", progress: "" },
);

export default TodayWidgetDefinition;
