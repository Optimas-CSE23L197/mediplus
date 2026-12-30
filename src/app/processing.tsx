import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';

import { Button, Card, Notice, Row, Screen, T } from '@/components/ui';
import { C } from '@/constants/theme';
import { MEDICINES, VENDORS } from '@/data/mock';
import { parseBill, type Word } from '@/ocr/parse-bill';
import { recognize } from '@/ocr/recognize';
import { usePurchase } from '@/store/purchase';

export default function Processing() {
  const [status, setStatus] = useState('Reading page 1');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { pages, setInvoice, setItems, clearExtraction } = usePurchase.getState();
      // Clear the previous bill so it can never appear as the result of this one.
      clearExtraction();
      try {
        if (!pages.length) throw new Error('Add at least one bill image.');
        if (pages.some((p) => p.kind === 'pdf')) {
          throw new Error('PDF files cannot be read on the phone yet. Add photos of the bill instead.');
        }
        const words: Word[][] = [];
        for (let i = 0; i < pages.length; i++) {
          if (cancelled) return;
          setStatus(`Reading page ${i + 1} of ${pages.length}`);
          words.push(await recognize(pages[i].uri));
        }
        const result = parseBill(words, VENDORS, MEDICINES);
        if (cancelled) return;
        if (!words.some(page => page.length)) {
          throw new Error('No readable text found. Retake the photo flat, in good light.');
        }
        setInvoice(result.invoice);
        setItems(result.items);
        router.replace('/match');
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not read the bill.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Screen
      title={error ? 'Bill not read' : 'Reading your bill'}
      subtitle="Text is recognised on this phone"
      footer={
        <>
          {error ? (
            <Button
              title="Enter purchase manually"
              onPress={() => {
                usePurchase.getState().clearExtraction();
                router.replace('/match');
              }}
            />
          ) : null}
          <Button title={error ? 'Back to pages' : 'Cancel'} kind="secondary" onPress={() => router.back()} />
        </>
      }>
      {error ? (
        <Notice tone="danger" text={error} />
      ) : (
        <Card>
          <Row>
            <ActivityIndicator color={C.primary} />
            <T>{status}</T>
          </Row>
        </Card>
      )}
    </Screen>
  );
}
