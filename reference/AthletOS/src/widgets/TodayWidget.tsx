import { Box, Column, Row, Text } from "@expo/ui/jetpack-compose";
import {
  background, clip, fillMaxSize, fillMaxWidth, height, openURL,
  paddingAll, Shapes, weight,
} from "@expo/ui/jetpack-compose/modifiers";
import { createWidget } from "expo-widgets";

export type TodayWidgetProps = {
  date: string;
  phase: string;
  primaryLabel: string;
  primaryValue: string;
  secondaryLabel: string;
  secondaryValue: string;
  tertiaryLabel: string;
  tertiaryValue: string;
  progress: string;
  actionLabel: string;
  actionUrl: string;
};

function TodayWidget(props: TodayWidgetProps) {
  "widget";
  const bg = "#17191E";
  const text = "#F4F5F7";
  const muted = "#9BA1AC";
  const accent = "#7D97FF";
  const onAccent = "#0C0D10";
  return (
    <Column modifiers={[fillMaxSize(), background(bg), clip(Shapes.RoundedCorner(24)), paddingAll(16)]} verticalArrangement="spaceBetween">
      <Row horizontalArrangement="spaceBetween" modifiers={[fillMaxWidth()]}>
        <Text style={{ fontSize: 12, fontWeight: "600" }} color={muted}>PERSONALOS · {props.date}</Text>
        <Text style={{ fontSize: 12 }} color={muted} maxLines={1} overflow="ellipsis">{props.progress}</Text>
      </Row>
      <Row horizontalArrangement="spaceBetween" modifiers={[fillMaxWidth()]}>
        <Column modifiers={[weight(1)]}><Text style={{ fontSize: 12 }} color={muted} maxLines={1}>{props.primaryLabel}</Text><Text style={{ fontSize: 27, fontWeight: "700" }} color={text} maxLines={1} overflow="ellipsis">{props.primaryValue}</Text></Column>
        <Column modifiers={[weight(1)]}><Text style={{ fontSize: 12 }} color={muted} maxLines={1}>{props.secondaryLabel}</Text><Text style={{ fontSize: 27, fontWeight: "700" }} color={text} maxLines={1} overflow="ellipsis">{props.secondaryValue}</Text></Column>
        <Column modifiers={[weight(1)]}><Text style={{ fontSize: 12 }} color={muted} maxLines={1}>{props.tertiaryLabel}</Text><Text style={{ fontSize: 27, fontWeight: "700" }} color={text} maxLines={1} overflow="ellipsis">{props.tertiaryValue}</Text></Column>
      </Row>
      <Box modifiers={[fillMaxWidth(), height(44), background(accent), clip(Shapes.RoundedCorner(16)), openURL(props.actionUrl)]} contentAlignment="center">
        <Text style={{ fontSize: 14, fontWeight: "700" }} color={onAccent}>{props.actionLabel}</Text>
      </Box>
    </Column>
  );
}

function TodaySmallWidget(props: TodayWidgetProps) {
  "widget";
  const bg = "#17191E";
  const text = "#F4F5F7";
  const muted = "#9BA1AC";
  const accent = "#7D97FF";
  const onAccent = "#0C0D10";
  return (
    <Column modifiers={[fillMaxSize(), background(bg), clip(Shapes.RoundedCorner(24)), paddingAll(16)]} verticalArrangement="spaceBetween">
      <Column>
        <Text style={{ fontSize: 12, fontWeight: "600" }} color={muted}>PERSONALOS · {props.phase}</Text>
        <Text style={{ fontSize: 12 }} color={muted} maxLines={1}>{props.primaryLabel}</Text>
        <Text style={{ fontSize: 30, fontWeight: "700" }} color={text} maxLines={1} overflow="ellipsis">{props.primaryValue}</Text>
        <Text style={{ fontSize: 12 }} color={muted} maxLines={1} overflow="ellipsis">{props.progress}</Text>
      </Column>
      <Box modifiers={[fillMaxWidth(), height(42), background(accent), clip(Shapes.RoundedCorner(15)), openURL(props.actionUrl)]} contentAlignment="center">
        <Text style={{ fontSize: 13, fontWeight: "700" }} color={onAccent}>{props.actionLabel}</Text>
      </Box>
    </Column>
  );
}

const INITIAL: TodayWidgetProps = {
  date: "", phase: "Heute", primaryLabel: "Schlaf", primaryValue: "—",
  secondaryLabel: "Wasser", secondaryValue: "—", tertiaryLabel: "Lernen", tertiaryValue: "—",
  progress: "0 / 0 Checks", actionLabel: "Check-in", actionUrl: "personalos://checkin",
};

export const TodayWidgetDefinition = createWidget<TodayWidgetProps>("TodayWidget", TodayWidget, INITIAL);
export const TodaySmallWidgetDefinition = createWidget<TodayWidgetProps>("TodaySmallWidget", TodaySmallWidget, INITIAL);
export default TodayWidgetDefinition;
