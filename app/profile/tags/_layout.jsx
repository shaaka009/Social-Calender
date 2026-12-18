import { Stack } from "expo-router";
import React from "react";
import { useTheme } from "../../../constants/theme";

const TagsLayout = () => {
  const theme = useTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.colors.background },
      }}
    />
  );
};

export default TagsLayout;
