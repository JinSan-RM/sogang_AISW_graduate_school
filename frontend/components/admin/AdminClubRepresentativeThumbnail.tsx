import type { ReactNode } from "react";
import { Image, StyleSheet, View, type ImageProps } from "react-native";
import type { MediaReference } from "../../utils/mediaAccess";
import MediaImage from "../MediaImage";
import { COLORS } from "./AdminControls";

type Props = Pick<ImageProps, "accessibilityLabel" | "onError" | "onLoad" | "source"> & {
  media?: MediaReference;
  size?: number;
  children?: ReactNode;
};

export default function AdminClubRepresentativeThumbnail({
  accessibilityLabel, media, source, onLoad, onError, size = 56, children,
}: Props) {
  const imageProps = { accessible: true, accessibilityLabel, resizeMode: "cover" as const, style: styles.image };
  let content = children;
  if (media) {
    content = <MediaImage media={media} {...imageProps} />;
  } else if (source) {
    content = <Image source={source} onLoad={onLoad} onError={onError} {...imageProps} />;
  }

  return <View style={[styles.frame, { width: size }]}>{content}</View>;
}

const styles = StyleSheet.create({
  frame: {
    aspectRatio: 1,
    maxWidth: "100%",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceAlt,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  image: { width: "100%", height: "100%" },
});
