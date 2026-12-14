import { Alert, Linking } from "react-native";

const documents = {
  이용약관: "https://www.notion.so/Drinky-33837b515a168017924eebac9c7e5a2a?source=copy_link",
  개인정보처리방침: "https://www.notion.so/Drinky-33837b515a1680b2a447df52e7b6179e?source=copy_link",
};

export async function openLegalDocument(title: keyof typeof documents) {
  try {
    await Linking.openURL(documents[title]);
  } catch {
    Alert.alert("문서를 열 수 없어요", "인터넷 연결을 확인하고 다시 시도해 주세요.");
  }
}
