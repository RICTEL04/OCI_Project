'use client'
import { useState, useEffect, useRef } from 'react';
import { Mic, MicOff, Volume2 } from 'lucide-react';
import { StoreMap } from './components/StoreMap';

export default function App() {
  const [isMicActive, setIsMicActive] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [productList, setProductList] = useState<string[]>([]);
  const [routeData, setRouteData] = useState<any>(null);
  const [currentInstruction, setCurrentInstruction] = useState(0);
  const [conversationHistory, setConversationHistory] = useState<Array<{role: string, content: string}>>([]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  
  const recognitionRef = useRef<any>(null);
  const synthRef = useRef<SpeechSynthesis | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      synthRef.current = window.speechSynthesis;
      
      // Inicializar reconocimiento de voz
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = false;
        recognition.lang = 'en-US';

        recognition.onstart = () => {
          setIsListening(true);
          console.log('✅ Recognition started - listening now');
          speak('I am listening. What do you need?');
        };

        recognition.onresult = (event: any) => {
          const last = event.results.length - 1;
          const text = event.results[last][0].transcript.toLowerCase().trim();
          
          // Ignore if currently speaking
          if (isSpeaking) {
            console.log('🔇 Ignored (speaking):', text);
            return;
          }
          
          console.log('🎤 HEARD:', text);
          setTranscript(text);
          handleVoiceCommand(text);
        };

        recognition.onerror = (event: any) => {
          console.error('Speech recognition error:', event.error);
          
          // Ignore "aborted" errors that occur when stopping normally
          if (event.error === 'aborted') {
            return;
          }
          
          // Only show error message for significant errors
          if (event.error === 'no-speech') {
            console.log('No speech detected, continuing...');
          } else if (event.error === 'audio-capture') {
            speak('No microphone detected. Please check permissions.');
            setIsMicActive(false);
            setIsListening(false);
          } else if (event.error === 'not-allowed') {
            speak('Microphone permission denied. Please allow microphone access.');
            setIsMicActive(false);
            setIsListening(false);
          } else {
            console.log('Continuing despite error:', event.error);
          }
        };

        recognition.onend = () => {
          console.log('Recognition ended, isMicActive:', isMicActive);
          if (isMicActive) {
            // Reintentar iniciar si el micrófono sigue activo
            try {
              setTimeout(() => {
                if (isMicActive) {
                  recognition.start();
                }
              }, 100);
            } catch (error) {
              console.log('Could not restart recognition:', error);
            }
          } else {
            setIsListening(false);
          }
        };

        recognitionRef.current = recognition;
      } else {
        alert('Your browser does not support voice recognition. Please use Chrome, Edge, or Safari.');
        console.error('Speech recognition not supported');
      }
    }

    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (error) {
          console.log('Error stopping recognition on cleanup:', error);
        }
      }
    };
  }, []);

  const speak = (text: string, callback?: () => void) => {
    if (!synthRef.current) return;

    // Set speaking flag and stop recognition completely
    setIsSpeaking(true);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
        console.log('🔇 Recognition STOPPED for speaking');
      } catch (e) {
        // Ignore
      }
    }

    synthRef.current.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = 0.9;
    utterance.pitch = 1;
    
    utterance.onend = () => {
      console.log('🔇 Finished speaking - staying paused');
      setIsSpeaking(false);
      
      if (callback) {
        callback();
      }
    };
    
    utterance.onerror = () => {
      setIsSpeaking(false);
    };
    
    synthRef.current.speak(utterance);
  };

  const handleVoiceCommand = async (command: string) => {
    console.log('📞 handleVoiceCommand called with:', command);
    
    // Shopping finished - restart listening
    if (command.toLowerCase().includes('shopping finished') || 
        command.toLowerCase().includes('compra finalizada') ||
        command.toLowerCase().includes('done shopping') ||
        command.toLowerCase().includes('finished')) {
      console.log('✅ Shopping finished - restarting recognition');
      speak('Thank you for shopping! Restarting assistant.', () => {
        setTimeout(() => {
          if (recognitionRef.current && isMicActive) {
            try {
              recognitionRef.current.start();
              setIsSpeaking(false);
              console.log('🔊 Recognition restarted - ready to listen');
            } catch (e) {
              console.log('Could not restart:', e);
            }
          }
        }, 1000);
      });
      return;
    }
    
    // Quick stop command (doesn't need AI)
    if (command.toLowerCase().includes('stop') || command.toLowerCase().includes('turn off')) {
      console.log('⏹️ Stop command detected');
      toggleMicrophone();
      return;
    }

    // Quick repeat command
    if (command.toLowerCase().includes('repeat')) {
      console.log('🔁 Repeat command detected');
      if (routeData && routeData.itemMapping) {
        speakRouteInstructions();
      } else {
        speak('No instructions to repeat.');
      }
      return;
    }

    // Use AI to process natural language
    console.log('🤖 Sending to AI...');
    await processNaturalLanguage(command);
  };

  const processNaturalLanguage = async (userMessage: string) => {
    try {
      console.log('🎤 User said:', userMessage);
      
      const response = await fetch('/api/chat-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          message: userMessage,
          history: conversationHistory,
          currentProducts: productList
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      console.log('🤖 Oci responds:', data);

      if (data.error) {
        console.error('❌ API Error:', data.error);
        speak('Sorry, I had trouble understanding that. Could you please repeat?');
        return;
      }

      // Update history
      const updatedHistory = [
        ...conversationHistory,
        { role: 'user', content: userMessage },
        { role: 'assistant', content: data.response }
      ];
      setConversationHistory(updatedHistory);

      // Speak response
      console.log('🔊 Speaking:', data.response);
      speak(data.response);

      // Handle products
      if (data.products && data.products.length > 0) {
        console.log('🛒 Products found:', data.products);
        setProductList(data.products);
        
        // Small delay before generating route so user hears the response first
        setTimeout(() => {
          generateRoute(data.products);
        }, 1500);
      }

    } catch (error) {
      console.error('❌ Error:', error);
      speak('Sorry, I encountered an error. Please try again.');
    }
  };

  const generateRoute = async (items: string[]) => {
    try {
      const res = await fetch('/api/generate-route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });

      const data = await res.json();

      if (data.error) {
        speak('Error generating route. Please try again.');
        return;
      }

      setRouteData(data);
      speakRouteInstructions(data);
    } catch (error) {
      speak('Connection error. Please try again.');
    }
  };

  const speakRouteInstructions = (data?: any) => {
    const routeInfo = data || routeData;
    if (!routeInfo || !routeInfo.itemMapping) return;
    
    let instructions = `Route calculated. You have ${routeInfo.itemMapping.length} products. `;

    routeInfo.itemMapping.forEach((mapping: any, index: number) => {
      instructions += `Stop ${index + 1}: ${mapping.item} in the ${mapping.zone.split('.')[1]} zone. `;
    });

    instructions += 'The route is shown on the map. Head to the exit when finished.';

    speak(instructions);
  };

  const toggleMicrophone = () => {
    if (!isMicActive) {
      console.log('🎤 Activating microphone...');
      setIsMicActive(true);
      
      if (recognitionRef.current) {
        try {
          recognitionRef.current.start();
        } catch (error) {
          const errorMessage = (error as Error).message;
          if (errorMessage.includes('already started')) {
            console.log('Recognition already active');
          } else {
            console.error('Error starting:', error);
            speak('Error starting voice recognition.');
            setIsMicActive(false);
          }
        }
      }
    } else {
      console.log('🎤 Deactivating microphone...');
      setIsMicActive(false);
      
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (error) {
          // Ignore
        }
      }
      
      setIsListening(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-start p-8">

      {/* Large Microphone Button */}
      <div className="flex-1 flex items-center justify-center w-full max-w-2xl">
        <button
          onClick={toggleMicrophone}
          className={`w-64 h-64 rounded-full flex items-center justify-center transition-all duration-300 shadow-2xl ${
            isMicActive
              ? 'bg-red-500 hover:bg-red-600 animate-pulse'
              : 'bg-blue-600 hover:bg-blue-700'
          }`}
          aria-label={isMicActive ? 'Deactivate microphone' : 'Activate microphone'}
        >
          {isMicActive ? (
            <Mic className="w-32 h-32 text-white" />
          ) : (
            <MicOff className="w-32 h-32 text-white" />
          )}
        </button>
      </div>

      {/* Status Text */}
      <div className="mb-8 text-center">
        <p className="text-xl font-bold text-gray-800 mb-2">
          {isListening 
            ? '🎤 Listening...'
            : 'Tap to activate microphone'}
        </p>
        {transcript && (
          <p className="text-gray-600 italic">
            Last command: {transcript}
          </p>
        )}
        {productList.length > 0 && (
          <div className="mt-4 p-4 bg-blue-50 rounded-lg">
            <p className="font-semibold text-blue-900">
              Products: {productList.join(', ')}
            </p>
          </div>
        )}
      </div>

      {/* Voice Commands Help */}
      <div className="w-full max-w-4xl mb-8 p-4 bg-white rounded-lg shadow">
        <h3 className="text-lg font-bold mb-2 flex items-center gap-2">
          <Volume2 className="w-5 h-5" />
          Natural Voice Assistant - Just speak naturally!
        </h3>
        <ul className="list-disc ml-6 text-gray-700 space-y-1">
          <li><strong>Click the microphone button</strong> to start</li>
          <li>"I need milk and bread" or "Get me some apples"</li>
          <li>"Where can I find tomatoes?"</li>
          <li>"Help me shop for dinner tonight"</li>
          <li>"Repeat" - Hear route again</li>
          <li><strong>"Shopping finished"</strong> - Restart after getting route</li>
          <li>"Stop" - Deactivate microphone</li>
        </ul>
        <p className="mt-2 text-sm text-gray-600 italic">💡 After hearing your route, say "Shopping finished" to make a new search</p>
      </div>

      {/* Store Map */}
      <div className="w-full max-w-4xl mb-8">
        <StoreMap 
          externalProductList={productList}
          externalRouteData={routeData}
        />
      </div>
    </div>
  );
}