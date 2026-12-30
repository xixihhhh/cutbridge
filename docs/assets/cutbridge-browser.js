/* CutBridge v0.8.0 Zero-Upload Browser Kernel — MIT License · 100% Local Execution */
"use strict";var CutBridge=(()=>{var an=Object.defineProperty;var Ki=Object.getOwnPropertyDescriptor;var Hi=Object.getOwnPropertyNames;var Xi=Object.prototype.hasOwnProperty;var Vi=(e,t)=>{for(var n in t)an(e,n,{get:t[n],enumerable:!0})},Wi=(e,t,n,i)=>{if(t&&typeof t=="object"||typeof t=="function")for(let r of Hi(t))!Xi.call(e,r)&&r!==n&&an(e,r,{get:()=>t[r],enumerable:!(i=Ki(t,r))||i.enumerable});return e};var Gi=e=>Wi(an({},"__esModule",{value:!0}),e);var Zr={};Vi(Zr,{BROWSER_VERSION:()=>Xr,BUILTIN_SAMPLES:()=>Vr,auditConversionFidelity:()=>xt,detectFormat:()=>ji,diffTimelines:()=>Yt,exportInBrowser:()=>Jr,inspectInBrowser:()=>qr,lintTimeline:()=>_t,normalizeFormat:()=>rn,parseTimeline:()=>Nn,repairInBrowser:()=>Yr,repairTimeline:()=>$n,serializeMarkersCsv:()=>gn});var Se=[{id:"fcp7-nest",fileName:"fcp7-nest.xml",format:"xmeml",titleEn:"FCP7 Nested Sequence",titleZh:"FCP7 XML \u5D4C\u5957\u5E8F\u5217",badgeEn:"Nesting \xB7 Red \u2192 Green",badgeZh:"\u5D4C\u5957\u5C55\u5E73 \xB7 \u7EA2\u8F6C\u7EFF",defaultTarget:"otio",content:`<?xml version="1.0" encoding="UTF-8"?>
<xmeml version="4">
  <sequence id="master">
    <name>Assembly</name><duration>50</duration>
    <rate><timebase>25</timebase><ntsc>FALSE</ntsc></rate>
    <media><video><track><clipitem id="picture">
      <name>Angle 1</name><start>0</start><end>50</end><in>5</in><out>55</out>
      <sequence id="inner"><duration>50</duration><media><video><track/></video></media></sequence>
    </clipitem></track></video></media>
  </sequence>
</xmeml>
`},{id:"dual-overlap",fileName:"dual-overlap.shot-manifest.json",format:"manifest",titleEn:"Bilingual Caption Overlap",titleZh:"\u4E2D\u82F1\u53CC\u8BED\u5B57\u5E55\u91CD\u53E0",badgeEn:"Captions \xB7 S1/S2 Split",badgeZh:"\u5B57\u5E55\u5206\u8F68 \xB7 S1/S2",defaultTarget:"otio",content:`{
  "schema_version": "1.0",
  "source_tool": "CutBridge corpus",
  "title": "Spot",
  "aspect_ratio": "16:9",
  "fps": 25,
  "shots": [
    {
      "id": "left",
      "source_uri": "/rushes/left.mov",
      "source_in_s": 0,
      "source_out_s": 2,
      "timeline_in_s": 0,
      "timeline_out_s": 2,
      "subtitles": [
        {
          "start_s": 1,
          "end_s": 2.6,
          "text": "\u73B0\u5728\uFF01",
          "language": "zh",
          "speaker": "VO0"
        },
        {
          "start_s": 1.64,
          "end_s": 3.04,
          "text": "Right now!",
          "language": "en",
          "speaker": "VO1"
        }
      ]
    },
    {
      "id": "right",
      "source_uri": "/rushes/right.mov",
      "source_in_s": 0,
      "source_out_s": 2,
      "timeline_in_s": 2,
      "timeline_out_s": 4
    }
  ]
}
`},{id:"speaker-overlap",fileName:"speaker-overlap.shot-manifest.json",format:"manifest",titleEn:"Multi-Speaker Overlap",titleZh:"\u591A\u4EBA\u5BF9\u767D\u4EA4\u53E0",badgeEn:"3 Speakers \xB7 S1/S2/S3",badgeZh:"3 \u8BF4\u8BDD\u4EBA \xB7 S1/S2/S3",defaultTarget:"otio",content:`{
  "schema_version": "1.0",
  "source_tool": "CutBridge corpus",
  "title": "Spot",
  "aspect_ratio": "16:9",
  "fps": 25,
  "shots": [
    {
      "id": "left",
      "source_uri": "/rushes/left.mov",
      "source_in_s": 0,
      "source_out_s": 2,
      "timeline_in_s": 0,
      "timeline_out_s": 2,
      "subtitles": [
        {
          "start_s": 0.4,
          "end_s": 2.08,
          "text": "Wait\u2026",
          "language": "en",
          "speaker": "VO0"
        },
        {
          "start_s": 1.68,
          "end_s": 2.32,
          "text": "Go!",
          "language": "en",
          "speaker": "VO1"
        },
        {
          "start_s": 2.28,
          "end_s": 3.2,
          "text": "Cut.",
          "language": "en",
          "speaker": "VO2"
        }
      ]
    },
    {
      "id": "right",
      "source_uri": "/rushes/right.mov",
      "source_in_s": 0,
      "source_out_s": 2,
      "timeline_in_s": 2,
      "timeline_out_s": 4
    }
  ]
}
`},{id:"mic-late",fileName:"mic-late.otio",format:"otio",titleEn:"Mic +80ms Late",titleZh:"\u5BF9\u767D\u665A 80ms \u97F3\u753B\u504F\u79FB",badgeEn:"Sync \xB7 +3840 Samples",badgeZh:"\u540C\u6B65 \xB7 +3840 \u91C7\u6837",defaultTarget:"otio",content:`{
  "OTIO_SCHEMA": "Timeline.1",
  "name": "mic-late",
  "global_start_time": {
    "OTIO_SCHEMA": "RationalTime.1",
    "rate": 25.0,
    "value": 0.0
  },
  "tracks": {
    "OTIO_SCHEMA": "Stack.1",
    "name": "tracks",
    "enabled": true,
    "children": [
      {
        "OTIO_SCHEMA": "Track.1",
        "name": "V1",
        "enabled": true,
        "children": [
          {
            "OTIO_SCHEMA": "Clip.2",
            "name": "camA",
            "source_range": {
              "OTIO_SCHEMA": "TimeRange.1",
              "duration": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 25.0
              },
              "start_time": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 25.0
              }
            },
            "enabled": true,
            "media_references": {
              "DEFAULT_MEDIA": {
                "OTIO_SCHEMA": "ExternalReference.1",
                "available_range": {
                  "OTIO_SCHEMA": "TimeRange.1",
                  "duration": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 600.0
                  },
                  "start_time": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 0.0
                  }
                },
                "target_url": "file:///rushes/camA.mov"
              }
            },
            "active_media_reference_key": "DEFAULT_MEDIA"
          },
          {
            "OTIO_SCHEMA": "Clip.2",
            "name": "camB",
            "source_range": {
              "OTIO_SCHEMA": "TimeRange.1",
              "duration": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 25.0
              },
              "start_time": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 25.0
              }
            },
            "enabled": true,
            "media_references": {
              "DEFAULT_MEDIA": {
                "OTIO_SCHEMA": "ExternalReference.1",
                "available_range": {
                  "OTIO_SCHEMA": "TimeRange.1",
                  "duration": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 600.0
                  },
                  "start_time": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 0.0
                  }
                },
                "target_url": "file:///rushes/camB.mov"
              }
            },
            "active_media_reference_key": "DEFAULT_MEDIA"
          }
        ],
        "kind": "Video"
      },
      {
        "OTIO_SCHEMA": "Track.1",
        "name": "ISO",
        "enabled": true,
        "children": [
          {
            "OTIO_SCHEMA": "Clip.2",
            "name": "micA",
            "source_range": {
              "OTIO_SCHEMA": "TimeRange.1",
              "duration": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 25.0
              },
              "start_time": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 25.0
              }
            },
            "enabled": true,
            "media_references": {
              "DEFAULT_MEDIA": {
                "OTIO_SCHEMA": "ExternalReference.1",
                "available_range": {
                  "OTIO_SCHEMA": "TimeRange.1",
                  "duration": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 600.0
                  },
                  "start_time": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 0.0
                  }
                },
                "target_url": "file:///rushes/micA.wav"
              }
            },
            "active_media_reference_key": "DEFAULT_MEDIA"
          },
          {
            "OTIO_SCHEMA": "Clip.2",
            "name": "micB",
            "source_range": {
              "OTIO_SCHEMA": "TimeRange.1",
              "duration": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 25.0
              },
              "start_time": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 25.0
              }
            },
            "enabled": true,
            "media_references": {
              "DEFAULT_MEDIA": {
                "OTIO_SCHEMA": "ExternalReference.1",
                "available_range": {
                  "OTIO_SCHEMA": "TimeRange.1",
                  "duration": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 600.0
                  },
                  "start_time": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 0.0
                  }
                },
                "target_url": "file:///rushes/micB.wav"
              }
            },
            "active_media_reference_key": "DEFAULT_MEDIA"
          }
        ],
        "kind": "Audio"
      }
    ]
  }
}
`},{id:"mic-swap",fileName:"mic-swap.otio",format:"otio",titleEn:"Wrong Mic (Cam B over A)",titleZh:"\u9519\u9EA6\uFF08B \u673A\u8986 A \u673A\uFF09",badgeEn:"Sync \xB7 Swap Plan",badgeZh:"\u9519\u9EA6 \xB7 \u4EA4\u6362\u65B9\u6848",defaultTarget:"otio",content:`{
  "OTIO_SCHEMA": "Timeline.1",
  "name": "mic-swap",
  "global_start_time": {
    "OTIO_SCHEMA": "RationalTime.1",
    "rate": 25.0,
    "value": 0.0
  },
  "tracks": {
    "OTIO_SCHEMA": "Stack.1",
    "name": "tracks",
    "enabled": true,
    "children": [
      {
        "OTIO_SCHEMA": "Track.1",
        "name": "V1",
        "enabled": true,
        "children": [
          {
            "OTIO_SCHEMA": "Clip.2",
            "name": "camA",
            "source_range": {
              "OTIO_SCHEMA": "TimeRange.1",
              "duration": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 25.0
              },
              "start_time": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 25.0
              }
            },
            "enabled": true,
            "media_references": {
              "DEFAULT_MEDIA": {
                "OTIO_SCHEMA": "ExternalReference.1",
                "available_range": {
                  "OTIO_SCHEMA": "TimeRange.1",
                  "duration": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 600.0
                  },
                  "start_time": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 0.0
                  }
                },
                "target_url": "file:///rushes/camA.mov"
              }
            },
            "active_media_reference_key": "DEFAULT_MEDIA"
          },
          {
            "OTIO_SCHEMA": "Clip.2",
            "name": "camB",
            "source_range": {
              "OTIO_SCHEMA": "TimeRange.1",
              "duration": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 25.0
              },
              "start_time": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 25.0
              }
            },
            "enabled": true,
            "media_references": {
              "DEFAULT_MEDIA": {
                "OTIO_SCHEMA": "ExternalReference.1",
                "available_range": {
                  "OTIO_SCHEMA": "TimeRange.1",
                  "duration": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 600.0
                  },
                  "start_time": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 0.0
                  }
                },
                "target_url": "file:///rushes/camB.mov"
              }
            },
            "active_media_reference_key": "DEFAULT_MEDIA"
          }
        ],
        "kind": "Video"
      },
      {
        "OTIO_SCHEMA": "Track.1",
        "name": "ISO",
        "enabled": true,
        "children": [
          {
            "OTIO_SCHEMA": "Clip.2",
            "name": "micA",
            "source_range": {
              "OTIO_SCHEMA": "TimeRange.1",
              "duration": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 25.0
              },
              "start_time": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 25.0
              }
            },
            "enabled": true,
            "media_references": {
              "DEFAULT_MEDIA": {
                "OTIO_SCHEMA": "ExternalReference.1",
                "available_range": {
                  "OTIO_SCHEMA": "TimeRange.1",
                  "duration": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 600.0
                  },
                  "start_time": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 0.0
                  }
                },
                "target_url": "file:///rushes/micA.wav"
              }
            },
            "active_media_reference_key": "DEFAULT_MEDIA"
          },
          {
            "OTIO_SCHEMA": "Clip.2",
            "name": "micB",
            "source_range": {
              "OTIO_SCHEMA": "TimeRange.1",
              "duration": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 25.0
              },
              "start_time": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 25.0
              }
            },
            "enabled": true,
            "media_references": {
              "DEFAULT_MEDIA": {
                "OTIO_SCHEMA": "ExternalReference.1",
                "available_range": {
                  "OTIO_SCHEMA": "TimeRange.1",
                  "duration": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 600.0
                  },
                  "start_time": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 0.0
                  }
                },
                "target_url": "file:///rushes/micB.wav"
              }
            },
            "active_media_reference_key": "DEFAULT_MEDIA"
          }
        ],
        "kind": "Audio"
      }
    ]
  }
}
`},{id:"same-stem",fileName:"same-stem.shot-manifest.json",format:"manifest",titleEn:"Proxy vs Master Same Stem",titleZh:"\u4EE3\u7406\u4E0E\u539F\u7247\u540C\u540D\u5F02\u540E\u7F00",badgeEn:"Relink \xB7 Score Disambig.",badgeZh:"\u56DE\u94FE \xB7 \u8BC4\u5206\u6D88\u6B67",defaultTarget:"otio",suggestedCandidates:[{relativePath:"A/take.mov",bytes:48200120,durationSec:2,fps:25,codec:"prores",resolution:"1920x1080"},{relativePath:"proxy/take.mp4",bytes:2410080,durationSec:2,fps:25,codec:"h264",resolution:"1280x720"}],content:`{
  "schema_version": "1.0",
  "source_tool": "CutBridge corpus",
  "title": "Spot",
  "aspect_ratio": "16:9",
  "fps": 25,
  "shots": [
    {
      "id": "shot",
      "source_uri": "lost/take.mxf",
      "source_in_s": 0,
      "source_out_s": 2,
      "timeline_in_s": 0,
      "timeline_out_s": 2
    }
  ]
}
`},{id:"tail-dissolve",fileName:"tail-dissolve.otio",format:"otio",titleEn:"OTIO End Dissolve (59f)",titleZh:"OTIO \u672B\u5C3E\u53E0\u5316\uFF0859 \u5E27\uFF09",badgeEn:"Handle \xB7 50+9f",badgeZh:"\u4F59\u91CF \xB7 50+9 \u5E27",defaultTarget:"fcpxml",content:`{
  "OTIO_SCHEMA": "Timeline.1",
  "name": "tail-dissolve",
  "global_start_time": {
    "OTIO_SCHEMA": "RationalTime.1",
    "rate": 25.0,
    "value": 0.0
  },
  "tracks": {
    "OTIO_SCHEMA": "Stack.1",
    "name": "tracks",
    "enabled": true,
    "children": [
      {
        "OTIO_SCHEMA": "Track.1",
        "name": "V1",
        "enabled": true,
        "children": [
          {
            "OTIO_SCHEMA": "Clip.2",
            "name": "Camera",
            "source_range": {
              "OTIO_SCHEMA": "TimeRange.1",
              "duration": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 50.0
              },
              "start_time": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 25.0
              }
            },
            "enabled": true,
            "media_references": {
              "DEFAULT_MEDIA": {
                "OTIO_SCHEMA": "ExternalReference.1",
                "available_range": {
                  "OTIO_SCHEMA": "TimeRange.1",
                  "duration": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 600.0
                  },
                  "start_time": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 0.0
                  }
                },
                "target_url": "file:///rushes/Camera.mov"
              }
            },
            "active_media_reference_key": "DEFAULT_MEDIA"
          },
          {
            "OTIO_SCHEMA": "Transition.1",
            "in_offset": {
              "OTIO_SCHEMA": "RationalTime.1",
              "rate": 25.0,
              "value": 4.0
            },
            "out_offset": {
              "OTIO_SCHEMA": "RationalTime.1",
              "rate": 25.0,
              "value": 9.0
            },
            "transition_type": "SMPTE_Dissolve"
          }
        ],
        "kind": "Video"
      }
    ]
  }
}
`},{id:"tail-gap",fileName:"tail-gap.otio",format:"otio",titleEn:"OTIO End Gap (67f)",titleZh:"OTIO \u5C3E\u677F\u7559\u9ED1\uFF0867 \u5E27\uFF09",badgeEn:"Gap \xB7 50+17f",badgeZh:"\u7559\u9ED1 \xB7 50+17 \u5E27",defaultTarget:"fcpxml",content:`{
  "OTIO_SCHEMA": "Timeline.1",
  "name": "tail-gap",
  "global_start_time": {
    "OTIO_SCHEMA": "RationalTime.1",
    "rate": 25.0,
    "value": 0.0
  },
  "tracks": {
    "OTIO_SCHEMA": "Stack.1",
    "name": "tracks",
    "enabled": true,
    "children": [
      {
        "OTIO_SCHEMA": "Track.1",
        "name": "V1",
        "enabled": true,
        "children": [
          {
            "OTIO_SCHEMA": "Clip.2",
            "name": "slate",
            "source_range": {
              "OTIO_SCHEMA": "TimeRange.1",
              "duration": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 50.0
              },
              "start_time": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 25.0
              }
            },
            "enabled": true,
            "media_references": {
              "DEFAULT_MEDIA": {
                "OTIO_SCHEMA": "ExternalReference.1",
                "available_range": {
                  "OTIO_SCHEMA": "TimeRange.1",
                  "duration": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 600.0
                  },
                  "start_time": {
                    "OTIO_SCHEMA": "RationalTime.1",
                    "rate": 25.0,
                    "value": 0.0
                  }
                },
                "target_url": "file:///rushes/slate.mov"
              }
            },
            "active_media_reference_key": "DEFAULT_MEDIA"
          },
          {
            "OTIO_SCHEMA": "Gap.1",
            "source_range": {
              "OTIO_SCHEMA": "TimeRange.1",
              "duration": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 17.0
              },
              "start_time": {
                "OTIO_SCHEMA": "RationalTime.1",
                "rate": 25.0,
                "value": 0.0
              }
            },
            "enabled": true
          }
        ],
        "kind": "Video"
      }
    ]
  }
}
`},{id:"capcut-sample",fileName:"draft_content.json",format:"capcut",titleEn:"CapCut / Jianying Draft",titleZh:"\u526A\u6620\u591A\u8F68\u6837\u4F8B\u8349\u7A3F",badgeEn:"5 Tracks \xB7 24s",badgeZh:"5 \u8F68 \xB7 24 \u79D2",defaultTarget:"fcpxml",content:`{
  "canvas_config": {
    "height": 1080,
    "ratio": "16:9",
    "width": 1920
  },
  "color_space": 0,
  "config": {
    "adjust_max_index": 1,
    "attachment_info": [],
    "combination_max_index": 1,
    "export_range": null,
    "extract_audio_last_index": 1,
    "lyrics_recognition_id": "",
    "lyrics_sync": true,
    "lyrics_taskinfo": [],
    "maintrack_adsorb": true,
    "material_save_mode": 0,
    "multi_language_current": "none",
    "multi_language_list": [],
    "multi_language_main": "none",
    "multi_language_mode": "none",
    "original_sound_last_index": 1,
    "record_audio_last_index": 1,
    "sticker_max_index": 1,
    "subtitle_keywords_config": null,
    "subtitle_recognition_id": "",
    "subtitle_sync": true,
    "subtitle_taskinfo": [],
    "system_font_list": [],
    "video_mute": false,
    "zoom_info_params": null
  },
  "cover": null,
  "create_time": 1735200000,
  "duration": 24000000,
  "extra_info": null,
  "fps": 30,
  "free_render_index_mode_on": false,
  "group_container": null,
  "id": "CB-SAMPLE-CAPCUT-DRAFT-001",
  "keyframe_graph_list": [],
  "keyframes": {
    "adjusts": [],
    "audios": [],
    "effects": [],
    "filters": [],
    "handwrites": [],
    "stickers": [],
    "texts": [],
    "videos": []
  },
  "last_modified_platform": {
    "app_id": 3704,
    "app_source": "lv",
    "app_version": "5.9.0",
    "os": "mac"
  },
  "platform": {
    "app_id": 3704,
    "app_source": "lv",
    "app_version": "5.9.0",
    "os": "mac"
  },
  "materials": {
    "ai_translates": [],
    "audio_balances": [],
    "audio_effects": [],
    "audio_fades": [],
    "audio_track_indexes": [],
    "audios": [
      {
        "id": "aud_vo_001",
        "name": "Voiceover_Master.wav",
        "path": "/Users/creator/Footage/ProductLaunch/Audio/Voiceover_Master.wav",
        "duration": 24000000,
        "type": "extract_music"
      },
      {
        "id": "aud_bgm_002",
        "name": "Midnight_Synth_BGM.wav",
        "path": "/Users/creator/Footage/ProductLaunch/Audio/Midnight_Synth_BGM.wav",
        "duration": 30000000,
        "type": "music"
      }
    ],
    "beats": [],
    "canvases": [],
    "chromas": [],
    "color_curves": [],
    "digital_humans": [],
    "drafts": [],
    "effects": [
      {
        "id": "flt_glow_001",
        "name": "Soft Glow Pro",
        "category_name": "Beauty Filter",
        "value": 0.65
      }
    ],
    "flowers": [],
    "green_screens": [],
    "handwrites": [],
    "hsl": [],
    "images": [],
    "log_color_wheels": [],
    "loudnesses": [],
    "manual_deformations": [],
    "masks": [],
    "material_animations": [],
    "material_colors": [],
    "multi_language_refs": [],
    "placeholders": [],
    "plugin_effects": [],
    "primary_color_wheels": [],
    "realtime_denoises": [],
    "shapes": [],
    "smart_crops": [],
    "smart_relights": [],
    "sound_channel_mappings": [],
    "speeds": [
      { "id": "spd_100", "mode": 0, "speed": 1.0, "type": "speed", "curve_speed": null },
      { "id": "spd_150", "mode": 0, "speed": 1.5, "type": "speed", "curve_speed": null },
      { "id": "spd_050", "mode": 0, "speed": 0.5, "type": "speed", "curve_speed": null }
    ],
    "stickers": [
      {
        "id": "stk_arrow_001",
        "name": "Viral Arrow Bounce",
        "category_name": "Animated Sticker"
      }
    ],
    "tail_leaders": [],
    "text_templates": [],
    "texts": [
      {
        "id": "txt_001",
        "type": "text",
        "content": "{\\"text\\":\\"Stop paying $99 to move CapCut drafts into DaVinci Resolve.\\",\\"styles\\":[{\\"range\\":[0,58],\\"size\\":8,\\"bold\\":true,\\"fill\\":{\\"alpha\\":1,\\"content\\":{\\"render_type\\":\\"solid\\",\\"solid\\":{\\"alpha\\":1,\\"color\\":[1,1,1]}}}}]}"
      },
      {
        "id": "txt_002",
        "type": "text",
        "content": "{\\"text\\":\\"One CLI command converts multi-track cuts, speed ramps & captions.\\",\\"styles\\":[{\\"range\\":[0,66],\\"size\\":8,\\"bold\\":true,\\"fill\\":{\\"alpha\\":1,\\"content\\":{\\"render_type\\":\\"solid\\",\\"solid\\":{\\"alpha\\":1,\\"color\\":[1,0.92,0.4]}}}}]}"
      },
      {
        "id": "txt_003",
        "type": "text",
        "content": "{\\"text\\":\\"Proprietary filters become yellow NLE timeline markers \u2014 zero silent loss.\\",\\"styles\\":[{\\"range\\":[0,74],\\"size\\":8,\\"bold\\":true,\\"fill\\":{\\"alpha\\":1,\\"content\\":{\\"render_type\\":\\"solid\\",\\"solid\\":{\\"alpha\\":1,\\"color\\":[1,1,1]}}}}]}"
      },
      {
        "id": "txt_004",
        "type": "text",
        "content": "{\\"text\\":\\"\u526A\u6620\u8349\u7A3F 3 \u79D2\u65E0\u635F\u8F6C\u8FBE\u82AC\u5947 / Premiere\uFF0C\u8FD8\u652F\u6301 git diff \u53EF\u89C6\u5316\u5BF9\u6BD4\u3002\\",\\"styles\\":[{\\"range\\":[0,44],\\"size\\":8,\\"bold\\":true,\\"fill\\":{\\"alpha\\":1,\\"content\\":{\\"render_type\\":\\"solid\\",\\"solid\\":{\\"alpha\\":1,\\"color\\":[0.45,0.9,1]}}}}]}"
      },
      {
        "id": "txt_005",
        "type": "text",
        "content": "{\\"text\\":\\"MIT Open Source \xB7 Explore CutBridge Studio locally.\\",\\"styles\\":[{\\"range\\":[0,51],\\"size\\":8,\\"bold\\":true,\\"fill\\":{\\"alpha\\":1,\\"content\\":{\\"render_type\\":\\"solid\\",\\"solid\\":{\\"alpha\\":1,\\"color\\":[1,1,1]}}}}]}"
      }
    ],
    "time_marks": [
      {
        "id": "tm_001",
        "title": "Hook Beat Drop",
        "note": "Align B-roll punch-in with vocal emphasis",
        "time": 5000000,
        "color": "cyan"
      }
    ],
    "transitions": [
      {
        "id": "trn_dissolve_001",
        "name": "Cross Dissolve",
        "duration": 500000,
        "type": "transition",
        "is_overlap": true
      }
    ],
    "video_effects": [],
    "video_trackings": [],
    "videos": [
      {
        "id": "vid_hook_001",
        "material_name": "Hook_Open.mov",
        "path": "/Users/creator/Footage/ProductLaunch/A-Roll/Hook_Open.mov",
        "duration": 15000000,
        "width": 1920,
        "height": 1080,
        "type": "video"
      },
      {
        "id": "vid_demo_002",
        "material_name": "Studio_Demo_A.mov",
        "path": "/Users/creator/Footage/ProductLaunch/A-Roll/Studio_Demo_A.mov",
        "duration": 20000000,
        "width": 1920,
        "height": 1080,
        "type": "video"
      },
      {
        "id": "vid_filler_003",
        "material_name": "Bloopers_Filler.mov",
        "path": "/Users/creator/Footage/ProductLaunch/A-Roll/Bloopers_Filler.mov",
        "duration": 10000000,
        "width": 1920,
        "height": 1080,
        "type": "video"
      },
      {
        "id": "vid_slowmo_004",
        "material_name": "Product_SlowMo.mov",
        "path": "/Users/creator/Footage/ProductLaunch/A-Roll/Product_SlowMo.mov",
        "duration": 12000000,
        "width": 1920,
        "height": 1080,
        "type": "video"
      },
      {
        "id": "vid_cta_005",
        "material_name": "Closing_CTA.mov",
        "path": "/Users/creator/Footage/ProductLaunch/A-Roll/Closing_CTA.mov",
        "duration": 10000000,
        "width": 1920,
        "height": 1080,
        "type": "video"
      },
      {
        "id": "vid_broll_006",
        "material_name": "Terminal_CLI_Broll.mov",
        "path": "/Users/creator/Footage/ProductLaunch/B-Roll/Terminal_CLI_Broll.mov",
        "duration": 12000000,
        "width": 1920,
        "height": 1080,
        "type": "video"
      },
      {
        "id": "vid_broll_007",
        "material_name": "Timeline_Waveform_Overlay.mov",
        "path": "/Users/creator/Footage/ProductLaunch/B-Roll/Timeline_Waveform_Overlay.mov",
        "duration": 10000000,
        "width": 1920,
        "height": 1080,
        "type": "video"
      }
    ],
    "vocal_beautifys": [],
    "vocal_separations": []
  },
  "mutable_config": null,
  "name": "ProductLaunch_Ep04_CapCut",
  "new_version": "110.0.0",
  "relationships": [],
  "render_index_track_mode_on": false,
  "retouch_cover": null,
  "source": "default",
  "static_cover_image_path": "",
  "time_marks": null,
  "tracks": [
    {
      "attribute": 0,
      "flag": 0,
      "id": "trk_v1",
      "is_default_name": true,
      "name": "V1 Main A-Roll",
      "type": "video",
      "segments": [
        {
          "id": "seg_v1_hook",
          "material_id": "vid_hook_001",
          "source_timerange": { "start": 1000000, "duration": 5000000 },
          "target_timerange": { "start": 0, "duration": 5000000 },
          "speed": 1.0,
          "volume": 1.0,
          "visible": true,
          "extra_material_refs": ["spd_100", "flt_glow_001"],
          "clip": {
            "alpha": 1.0,
            "rotation": 0.0,
            "scale": { "x": 1.0, "y": 1.0 },
            "transform": { "x": 0.0, "y": 0.0 },
            "flip": { "horizontal": false, "vertical": false }
          }
        },
        {
          "id": "seg_v1_demo",
          "material_id": "vid_demo_002",
          "source_timerange": { "start": 2000000, "duration": 9000000 },
          "target_timerange": { "start": 5000000, "duration": 6000000 },
          "speed": 1.5,
          "volume": 1.0,
          "visible": true,
          "extra_material_refs": ["spd_150"],
          "clip": {
            "alpha": 1.0,
            "rotation": 0.0,
            "scale": { "x": 1.05, "y": 1.05 },
            "transform": { "x": 0.0, "y": 0.0 },
            "flip": { "horizontal": false, "vertical": false }
          }
        },
        {
          "id": "seg_v1_filler",
          "material_id": "vid_filler_003",
          "source_timerange": { "start": 0, "duration": 3000000 },
          "target_timerange": { "start": 11000000, "duration": 3000000 },
          "speed": 1.0,
          "volume": 1.0,
          "visible": true,
          "extra_material_refs": ["spd_100"],
          "clip": {
            "alpha": 1.0,
            "rotation": 0.0,
            "scale": { "x": 1.0, "y": 1.0 },
            "transform": { "x": 0.0, "y": 0.0 },
            "flip": { "horizontal": false, "vertical": false }
          }
        },
        {
          "id": "seg_v1_slowmo",
          "material_id": "vid_slowmo_004",
          "source_timerange": { "start": 1000000, "duration": 3000000 },
          "target_timerange": { "start": 14000000, "duration": 6000000 },
          "speed": 0.5,
          "volume": 0.5,
          "visible": true,
          "extra_material_refs": ["spd_050", "trn_dissolve_001"],
          "clip": {
            "alpha": 1.0,
            "rotation": 0.0,
            "scale": { "x": 1.0, "y": 1.0 },
            "transform": { "x": 0.0, "y": 0.0 },
            "flip": { "horizontal": false, "vertical": false }
          }
        },
        {
          "id": "seg_v1_cta",
          "material_id": "vid_cta_005",
          "source_timerange": { "start": 0, "duration": 4000000 },
          "target_timerange": { "start": 20000000, "duration": 4000000 },
          "speed": 1.0,
          "volume": 1.0,
          "visible": true,
          "extra_material_refs": ["spd_100"],
          "clip": {
            "alpha": 1.0,
            "rotation": 0.0,
            "scale": { "x": 1.0, "y": 1.0 },
            "transform": { "x": 0.0, "y": 0.0 },
            "flip": { "horizontal": false, "vertical": false }
          }
        }
      ]
    },
    {
      "attribute": 0,
      "flag": 0,
      "id": "trk_v2",
      "is_default_name": false,
      "name": "V2 B-Roll Overlay",
      "type": "video",
      "segments": [
        {
          "id": "seg_v2_cli",
          "material_id": "vid_broll_006",
          "source_timerange": { "start": 0, "duration": 4000000 },
          "target_timerange": { "start": 5500000, "duration": 4000000 },
          "speed": 1.0,
          "volume": 0.0,
          "visible": true,
          "extra_material_refs": ["spd_100"],
          "clip": {
            "alpha": 0.92,
            "rotation": 0.0,
            "scale": { "x": 0.72, "y": 0.72 },
            "transform": { "x": 0.18, "y": 0.12 },
            "flip": { "horizontal": false, "vertical": false }
          }
        },
        {
          "id": "seg_v2_wave",
          "material_id": "vid_broll_007",
          "source_timerange": { "start": 0, "duration": 3500000 },
          "target_timerange": { "start": 15000000, "duration": 3500000 },
          "speed": 1.0,
          "volume": 0.0,
          "visible": true,
          "extra_material_refs": ["spd_100"],
          "clip": {
            "alpha": 0.85,
            "rotation": 0.0,
            "scale": { "x": 0.8, "y": 0.8 },
            "transform": { "x": 0.0, "y": -0.1 },
            "flip": { "horizontal": false, "vertical": false }
          }
        }
      ]
    },
    {
      "attribute": 0,
      "flag": 0,
      "id": "trk_a1",
      "is_default_name": false,
      "name": "A1 Voiceover",
      "type": "audio",
      "segments": [
        {
          "id": "seg_a1_vo",
          "material_id": "aud_vo_001",
          "source_timerange": { "start": 0, "duration": 23500000 },
          "target_timerange": { "start": 0, "duration": 23500000 },
          "speed": 1.0,
          "volume": 1.0,
          "visible": true,
          "extra_material_refs": ["spd_100"]
        }
      ]
    },
    {
      "attribute": 0,
      "flag": 0,
      "id": "trk_a2",
      "is_default_name": false,
      "name": "A2 BGM",
      "type": "audio",
      "segments": [
        {
          "id": "seg_a2_bgm",
          "material_id": "aud_bgm_002",
          "source_timerange": { "start": 0, "duration": 24000000 },
          "target_timerange": { "start": 0, "duration": 24000000 },
          "speed": 1.0,
          "volume": 0.2512,
          "visible": true,
          "extra_material_refs": ["spd_100"]
        }
      ]
    },
    {
      "attribute": 0,
      "flag": 0,
      "id": "trk_t1",
      "is_default_name": false,
      "name": "T1 Bilingual Captions",
      "type": "text",
      "segments": [
        {
          "id": "seg_t1_1",
          "material_id": "txt_001",
          "target_timerange": { "start": 300000, "duration": 4200000 },
          "visible": true,
          "extra_material_refs": [],
          "clip": { "alpha": 1.0, "rotation": 0, "scale": { "x": 1, "y": 1 }, "transform": { "x": 0, "y": -0.7 } }
        },
        {
          "id": "seg_t1_2",
          "material_id": "txt_002",
          "target_timerange": { "start": 5000000, "duration": 5400000 },
          "visible": true,
          "extra_material_refs": [],
          "clip": { "alpha": 1.0, "rotation": 0, "scale": { "x": 1, "y": 1 }, "transform": { "x": 0, "y": -0.7 } }
        },
        {
          "id": "seg_t1_3",
          "material_id": "txt_003",
          "target_timerange": { "start": 11000000, "duration": 4200000 },
          "visible": true,
          "extra_material_refs": [],
          "clip": { "alpha": 1.0, "rotation": 0, "scale": { "x": 1, "y": 1 }, "transform": { "x": 0, "y": -0.7 } }
        },
        {
          "id": "seg_t1_4",
          "material_id": "txt_004",
          "target_timerange": { "start": 15600000, "duration": 4000000 },
          "visible": true,
          "extra_material_refs": [],
          "clip": { "alpha": 1.0, "rotation": 0, "scale": { "x": 1, "y": 1 }, "transform": { "x": 0, "y": -0.7 } }
        },
        {
          "id": "seg_t1_5",
          "material_id": "txt_005",
          "target_timerange": { "start": 20000000, "duration": 3800000 },
          "visible": true,
          "extra_material_refs": [],
          "clip": { "alpha": 1.0, "rotation": 0, "scale": { "x": 1, "y": 1 }, "transform": { "x": 0, "y": -0.7 } }
        }
      ]
    },
    {
      "attribute": 0,
      "flag": 0,
      "id": "trk_stk1",
      "is_default_name": false,
      "name": "Stickers",
      "type": "sticker",
      "segments": [
        {
          "id": "seg_stk_1",
          "material_id": "stk_arrow_001",
          "target_timerange": { "start": 5500000, "duration": 2500000 },
          "visible": true,
          "extra_material_refs": []
        }
      ]
    }
  ],
  "update_time": 1735201000,
  "version": 360000
}
`}];var Yi=new Uint32Array([1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298]);function st(e,t){return e>>>t|e<<32-t}function Ji(e){let t=new TextEncoder().encode(e),n=t.length*8,i=t.length+9+63>>6<<6,r=new Uint8Array(i);r.set(t),r[t.length]=128;let o=new DataView(r.buffer);o.setUint32(i-8,Math.floor(n/4294967296),!1),o.setUint32(i-4,n>>>0,!1);let s=1779033703,l=3144134277,p=1013904242,g=2773480762,y=1359893119,F=2600822924,I=528734635,x=1541459225,m=new Uint32Array(64);for(let c=0;c<i;c+=64){for(let b=0;b<16;b++)m[b]=o.getUint32(c+b*4,!1);for(let b=16;b<64;b++){let O=st(m[b-15],7)^st(m[b-15],18)^m[b-15]>>>3,$=st(m[b-2],17)^st(m[b-2],19)^m[b-2]>>>10;m[b]=m[b-16]+O+m[b-7]+$>>>0}let T=s,h=l,u=p,v=g,_=y,L=F,d=I,w=x;for(let b=0;b<64;b++){let O=st(_,6)^st(_,11)^st(_,25),$=_&L^~_&d,R=w+O+$+Yi[b]+m[b]>>>0,U=st(T,2)^st(T,13)^st(T,22),P=T&h^T&u^h&u,E=U+P>>>0;w=d,d=L,L=_,_=v+R>>>0,v=u,u=h,h=T,T=R+E>>>0}s=s+T>>>0,l=l+h>>>0,p=p+u>>>0,g=g+v>>>0,y=y+_>>>0,F=F+L>>>0,I=I+d>>>0,x=x+w>>>0}return[s,l,p,g,y,F,I,x].map(c=>c.toString(16).padStart(8,"0")).join("")}function Dn(){let e="";return{update(t){return e+=typeof t=="string"?t:String(t),this},digest(){return Ji(e)}}}function sn(){return globalThis.crypto&&typeof globalThis.crypto.randomUUID=="function"?globalThis.crypto.randomUUID():"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,e=>{let t=Math.random()*16|0;return(e==="x"?t:t&3|8).toString(16)})}function Ue(e,t){let n=String(e??"").replace(/\\/g,"/").replace(/\/+$/,""),i=n.lastIndexOf("/"),r=i>=0?n.slice(i+1):n;return t&&r.endsWith(t)&&(r=r.slice(0,r.length-t.length)),r}var Ut=10000000000n;function Bn(e){return e<0n?-e:e}function pt(e,t){let n=Bn(e),i=Bn(t);for(;i!==0n;){let r=n%i;n=i,i=r}return n===0n?1n:n}function et(e){if(!Number.isFinite(e.value)||!Number.isFinite(e.rate)||e.rate===0)throw new Error(`Invalid RationalTime: ${JSON.stringify(e)}`);let t=e.rate<0?-1n:1n,n=BigInt(Math.round(e.value))*t,i=BigInt(Math.round(Math.abs(e.rate)));if(i===0n)throw new Error("RationalTime rate cannot be 0");if(n===0n)return{value:0,rate:Number(i<=Ut?i:1n)};let r=pt(n,i);if(n/=r,i/=r,i>Ut){let o=(n*1000000n+(n>=0n?i/2n:-(i/2n)))/i;return et({value:Number(o),rate:1e6})}return{value:Number(n),rate:Number(i)}}function re(e=30){return{value:0,rate:e}}function mt(e,t){if(!Number.isFinite(e)||e<=0)return{num:30,den:1,dropFrame:!1};if(Math.abs(e-24e3/1001)<.01)return{num:24e3,den:1001,dropFrame:!1};if(Math.abs(e-3e4/1001)<.01)return{num:3e4,den:1001,dropFrame:t??!0};if(Math.abs(e-6e4/1001)<.02)return{num:6e4,den:1001,dropFrame:t??!0};let n=Math.round(e);if(Math.abs(e-n)<.001)return{num:n,den:1,dropFrame:!1};let i=Math.round(e*1e3),r=Number(pt(BigInt(i),1000n));return{num:i/r,den:1e3/r,dropFrame:!1}}function Ne(e){return e.num/e.den}function Pn(e){return e.den===1001}function Zi(e){return et({value:e.den,rate:e.num})}function ce(e,t){let i=BigInt(Math.round(e))*BigInt(t.den),r=BigInt(t.num),o=pt(i,r);return{value:Number(i/o),rate:Number(r/o)}}function pe(e,t){let n=BigInt(Math.round(e.value))*BigInt(t.num),i=BigInt(Math.round(e.rate))*BigInt(t.den);if(i===0n)return 0;let r=i/2n,o=n>=0n?(n+r)/i:(n-r)/i;return Number(o)}function Ae(e,t){return ce(pe(e,t),t)}function _e(e){return et({value:Math.round(e),rate:1e6})}function ve(e){let t=BigInt(Math.round(e.value))*1000000n,n=BigInt(Math.round(e.rate)),i=n/2n;return Number(t>=0n?(t+i)/n:(t-i)/n)}function Re(e,t){if(!Number.isFinite(e))return re(t?.num??1e3);if(t){let n=Math.round(e*(t.num/t.den));return ce(n,t)}return et({value:Math.round(e*1e6),rate:1e6})}function H(e){return e.value/e.rate}function je(e){return e.value*1e3/e.rate}function le(e,t){let n=BigInt(Math.round(e.value)),i=BigInt(Math.round(e.rate)),r=BigInt(Math.round(t.value)),o=BigInt(Math.round(t.rate)),s=pt(i,o),l=i/s*o,p=n*(o/s)+r*(i/s),g=pt(p,l),y=p/g,F=l/g;if(F>Ut){let I=(y*1000000n+(y>=0n?F/2n:-(F/2n)))/F;return et({value:Number(I),rate:1e6})}return{value:Number(y),rate:Number(F)}}function te(e,t){return le(e,{value:-t.value,rate:t.rate})}function Qi(e,t,n){let i=BigInt(Math.round(e.value))*BigInt(Math.round(t)),r=BigInt(Math.round(e.rate))*BigInt(Math.round(n)),o=pt(i,r),s=i/o,l=r/o;if(l>Ut){let p=(s*1000000n+(s>=0n?l/2n:-(l/2n)))/l;return et({value:Number(p),rate:1e6})}return{value:Number(s),rate:Number(l)}}function Be(e,t){if(!Number.isFinite(t)||t===1)return et(e);let n=Math.round(t*1e4);return Qi(e,n,1e4)}function J(e,t){let n=BigInt(Math.round(e.value))*BigInt(Math.round(t.rate)),i=BigInt(Math.round(t.value))*BigInt(Math.round(e.rate));return n<i?-1:n>i?1:0}function We(e,t){return J(e,t)>=0?e:t}function ot(e,t){return J(e,t)<=0?e:t}function Te(e){if(!e)return re(30);let t=e.trim().replace(/s$/i,"");if(!t)return re(30);if(t.split("/").some(i=>Math.abs(Number(i))>Number.MAX_SAFE_INTEGER))throw new Error("Unsafe time value in FCPXML. Use a smaller numerator or denominator.");if(t.includes("/")){let[i,r]=t.split("/"),o=Number(i),s=Number(r);if(Number.isFinite(o)&&Number.isFinite(s)&&s!==0)return et({value:Math.round(o),rate:Math.round(s)})}let n=Number(t);if(!Number.isFinite(n))throw new Error(`Cannot parse FCPXML time string: "${e}"`);return Number.isInteger(n)?{value:n,rate:1}:Re(n)}function ye(e,t){let n=t?Ae(e,t):et(e);return n.value===0?"0s":n.rate===1?`${n.value}s`:`${n.value}/${n.rate}s`}function Ln(e){let t=Te(e);if(t.value<=0)return{num:30,den:1,dropFrame:!1};let n=t.value===1001&&(t.rate===3e4||t.rate===6e4);return{num:t.rate,den:t.value,dropFrame:n}}function Un(e){let t=Zi(e);return`${t.value}/${t.rate}s`}function Ve(e){return String(Math.floor(e)).padStart(2,"0")}function er(e){return String(Math.floor(e)).padStart(3,"0")}function oe(e,t){let n=Math.max(0,pe(e,t)),i=Math.round(t.num/t.den);if(!!(t.dropFrame&&t.den===1001&&(i===30||i===60))){let F=i===60?4:2,I=i*60-F,x=I*10+F,m=Math.floor(n/x),c=n%x,T=n;c>=F?T+=F*9*m+F*Math.floor((c-F)/I):T+=F*9*m;let h=T%i,u=Math.floor(T/i),v=u%60,_=Math.floor(u/60),L=_%60,d=Math.floor(_/60);return`${Ve(d)}:${Ve(L)}:${Ve(v)};${Ve(h)}`}let o=n%i,s=Math.floor(n/i),l=s%60,p=Math.floor(s/60),g=p%60,y=Math.floor(p/60);return`${Ve(y)}:${Ve(g)}:${Ve(l)}:${Ve(o)}`}function ze(e,t){let n=e.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})([:;])(\d{2})$/);if(!n)throw new Error(`Invalid SMPTE timecode: "${e}"`);let i=Number(n[1]),r=Number(n[2]),o=Number(n[3]),s=n[4],l=Number(n[5]),p=Math.round(t.num/t.den),g=s===";"||!!(t.dropFrame&&t.den===1001&&(p===30||p===60)),y=(i*3600+r*60+o)*p+l;if(g&&(p===30||p===60)){let F=p===60?4:2,I=i*60+r,x=F*(I-Math.floor(I/10));y-=x}return ce(Math.max(0,y),t)}function $t(e,t=","){let n=Math.max(0,Math.round(je(e))),i=n%1e3,r=Math.floor(n/1e3),o=r%60,s=Math.floor(r/60),l=s%60,p=Math.floor(s/60);return`${Ve(p)}:${Ve(l)}:${Ve(o)}${t}${er(i)}`}function Et(e){let t=e.trim(),n=t.match(/^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})$/);if(n){let r=Number(n[4].padEnd(3,"0")),o=(Number(n[1])*3600+Number(n[2])*60+Number(n[3]))*1e3+r;return et({value:o,rate:1e3})}let i=t.match(/^(\d{1,2}):(\d{2})[,.](\d{1,3})$/);if(i){let r=Number(i[3].padEnd(3,"0")),o=(Number(i[1])*60+Number(i[2]))*1e3+r;return et({value:o,rate:1e3})}throw new Error(`Invalid subtitle timestamp: "${e}"`)}function on(e){let t=Math.max(0,Math.round(je(e)/10)),n=t%100,i=Math.floor(t/100),r=i%60,o=Math.floor(i/60),s=o%60;return`${Math.floor(o/60)}:${Ve(s)}:${Ve(r)}.${Ve(n)}`}function cn(e){let t=e.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})\.(\d{1,3})$/);if(!t)throw new Error(`Invalid ASS timestamp: "${e}"`);let n=t[4],i=n.length===3?Math.round(Number(n)/10):Number(n.padEnd(2,"0")),r=(Number(t[1])*3600+Number(t[2])*60+Number(t[3]))*100+i;return et({value:r,rate:100})}function nt(e){if(!Number.isFinite(e)||e<=0)return-96;let t=20*Math.log10(e);return Math.max(-96,Math.round(t*100)/100)}function it(e){return!Number.isFinite(e)||e<=-96?0:Math.round(Math.pow(10,e/20)*1e4)/1e4}function jn(e,t){let n,i;for(let p of e.clips)(!n||J(p.timelineIn,n.timelineIn)<0)&&(n=p),(!i||J(p.timelineOut,i.timelineOut)>=0)&&(i=p);let r=i?.timelineOut??re(t),o=n?.timelineIn.value===0&&n.transitionIn?.inOffset,s=o?le(r,o):r,l=e.trailingGap?.value?e.trailingGap:i?.transitionOut?.outOffset;return{occupied:s,duration:l?le(s,l):s}}function Pe(e){let t=re(e.fps.num);for(let n of e.tracks)t=We(t,jn(n,e.fps.num).duration);return t}function Ge(e,t){if(t.value<=0)return;e.length||e.push({id:"v1",kind:"video",index:0,name:"V1 Main",clips:[]});let n=e[0],i;for(let r of e){let o=jn(r,t.rate);!r.trailingGap?.value&&J(t,o.occupied)>0&&J(t,o.duration)<0&&(r.trailingGap=te(t,o.occupied),o.duration=t),(!i||J(o.duration,i.duration)>0)&&(n=r,i=o)}i&&J(t,i.duration)>0&&(n.trailingGap=te(t,i.occupied))}function ut(e){return te(e.timelineOut,e.timelineIn)}function zn(e){return te(e.sourceOut,e.sourceIn)}function Kn(e,t){if(!Number.isFinite(e)||!Number.isFinite(t)||e<=0||t<=0)return"16:9";let n=Math.round(e),i=Math.round(t),r=Number(pt(BigInt(n),BigInt(i)));return`${n/r}:${i/r}`}function Hn(e){let t=e.trim();if(t==="9:16")return{width:1080,height:1920};if(t==="16:9")return{width:1920,height:1080};if(t==="1:1")return{width:1080,height:1080};if(t==="4:5")return{width:1080,height:1350};if(t==="4:3")return{width:1440,height:1080};let n=t.match(/^(\d+)\s*:\s*(\d+)$/);if(n){let i=Number(n[1]),r=Number(n[2]);if(i>0&&r>0)return i>=r?{width:1920,height:Math.round(1920*r/i)}:{width:1080,height:Math.round(1080*r/i)}}return{width:1920,height:1080}}function yt(e){return structuredClone(e)}function jt(e){let t=yt(e);for(let n of t.tracks)n.clips.sort((i,r)=>{let o=J(i.timelineIn,r.timelineIn);return o!==0?o:J(i.timelineOut,r.timelineOut)});return t.markers.sort((n,i)=>J(n.time,i.time)),t}function Tt(e){return e?Math.abs(e.x)>1e-4||Math.abs(e.y)>1e-4||Math.abs(e.scaleX-1)>1e-4||Math.abs(e.scaleY-1)>1e-4||Math.abs(e.rotation)>1e-4||!!e.flipH||!!e.flipV:!1}function Le(e){return e?Math.abs(e.left)>1e-4||Math.abs(e.right)>1e-4||Math.abs(e.top)>1e-4||Math.abs(e.bottom)>1e-4:!1}function ct(e){return e?Object.values(e).some(t=>Array.isArray(t)&&t.length>0):!1}function ln(e){if(!e)return 0;let t=0;for(let n of Object.values(e))Array.isArray(n)&&(t+=n.length);return t}function Ke(e){if(!e)return!1;let t=re(1);return!!(e.fadeIn&&J(e.fadeIn,t)>0||e.fadeOut&&J(e.fadeOut,t)>0)}function Xn(e){let t=2166136261;for(let n=0;n<e.length;n++)t^=e.charCodeAt(n),t=Math.imul(t,16777619);return((t>>>0)%1679616).toString(36).toUpperCase().padStart(4,"0")}function Vn(e){let t=e.replace(/\\/g,"/").trim(),n=t.split("/").pop()??t,i=n.lastIndexOf(".");return i>0?n.slice(0,i):n}function Fe(e,t=1){let n=e.trim();if(!n)return`REEL_${String(t).padStart(3,"0")}`;let r=Vn(n).toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^_+|_+$/g,"");if(r.length>=2&&r.length<=20)return r;let o=Xn(n);return r.length>20?`${r.slice(0,15)}_${o}`:`REEL_${o}`}function dn(e,t=1){let n=e.trim();if(!n)return`R${String(t).padStart(7,"0")}`;let r=Vn(n).toUpperCase().replace(/[^A-Z0-9]/g,"");if(r.length>=2&&r.length<=8)return r;let o=Xn(n);return r.length>8?`${r.slice(0,4)}${o}`:`RL${o}${String(t%100).padStart(2,"0")}`}function zt(e){let t=yt(e),n=new Map;for(let r=0;r<t.assets.length;r++){let o=t.assets[r];(!o.reelName||!o.reelName.trim())&&(o.reelName=Fe(o.path||o.name,r+1)),n.set(o.id,o.reelName)}let i=1;for(let r of t.tracks)if(r.kind!=="subtitle")for(let o of r.clips)(!o.reelName||!o.reelName.trim())&&(o.reelName=(o.assetId?n.get(o.assetId):void 0)||Fe(o.sourcePath||o.name,i)),i++;return t}function tt(e){let t=[];for(let n of e.tracks)for(let i of n.clips)t.push({track:n,clip:i});return t}function gt(e){let t=[];for(let n of e.tracks)if(n.kind==="subtitle")for(let i of n.clips)i.text&&i.text.trim()&&t.push(i);return t.sort((n,i)=>J(n.timelineIn,i.timelineIn)),t}var Kt=class extends Error{code="CAPCUT_DRAFT_ENCRYPTED";guidance;constructor(t){let n=t?` (${t})`:"",i=["CapCut / Jianying 6.x+ encrypts draft_content.json on disk in newer builds.","1. Check the same draft folder for plaintext fallback files: `template.json`, `draft_content.json.bak`, or `draft_info.json`.","2. Or open the draft in CapCut/Jianying 5.9 (or export an SRT / copy via plaintext draft template) and pass that folder to `cutbridge convert`.","3. Note: CutBridge writes plaintext drafts. Check import support in your installed editor before delivery."];super(`Encrypted CapCut/Jianying draft detected${n}: draft_content.json is not valid plaintext JSON.
${i.join(`
`)}`),this.name="EncryptedCapCutDraftError",this.guidance=i}};function fn(e){let t=typeof Buffer<"u"&&Buffer.isBuffer(e)?e.toString("utf8"):String(e),n=t.replace(/^\uFEFF/,"").trim();if(!n)return!1;if(n.startsWith("{"))try{let s=JSON.parse(n);return!!(s&&typeof s=="object"&&s.encrypted===!0&&!s.tracks)}catch{return!1}let i=t.includes("\0"),r=/^[A-Za-z0-9+/=\s_-]{32,}$/.test(n.slice(0,256)),o=/[\x00-\x08\x0E-\x1F]/.test(t.slice(0,128));return i||r||o}function he(e){return e&&typeof e=="object"&&!Array.isArray(e)?e:null}function Ie(e){return Array.isArray(e)?e:[]}function Q(e,t=""){return typeof e=="string"?e:t}function ue(e,t=0){return typeof e=="number"&&Number.isFinite(e)?e:t}function Gn(e){let t=Q(e);if(!t)return{text:""};let n=t.trim();if(n.startsWith("{"))try{let i=JSON.parse(n),r=Q(i.text),o=Ie(i.styles),s=he(o[0]),l=s&&ue(s.size,0)||void 0,p=s&&typeof s.bold=="boolean"?s.bold:void 0,g,y=he(s?.fill),F=he(y?.content),I=he(F?.solid),x=Ie(I?.color);return x.length===3&&x.every(m=>typeof m=="number")&&(g=`#${x.map(c=>Math.max(0,Math.min(255,Math.round(c*255))).toString(16).padStart(2,"0")).join("").toUpperCase()}`),{text:r,fontSize:l,color:g,bold:p}}catch{return{text:n.replace(/<[^>]+>/g,"").trim()}}return{text:n.replace(/<[^>]+>/g,"").trim()}}function tr(e,t,n){let i=e.toLowerCase();return i.includes("bgm")||i.includes("music")||i.includes("\u914D\u4E50")?"bgm":i.includes("voice")||i.includes("vo")||i.includes("narration")||i.includes("\u914D\u97F3")||i.includes("\u53E3\u64AD")?"voiceover":t.some(s=>/bgm|music|track|beat|lofi|配乐/i.test(s.name))?"bgm":t.some(s=>/voice|vo|narration|speech|配音/i.test(s.name))?"voiceover":n===0?"audio":"bgm"}var pn={KFTypePositionX:"positionX",KFTypePositionY:"positionY",KFTypeScaleX:"scaleX",KFTypeScaleY:"scaleY",KFTypeRotation:"rotation",KFTypeAlpha:"opacity",KFTypeVolume:"volumeDb"},nr={positionX:"KFTypePositionX",positionY:"KFTypePositionY",scaleX:"KFTypeScaleX",scaleY:"KFTypeScaleY",rotation:"KFTypeRotation",opacity:"KFTypeAlpha",volumeDb:"KFTypeVolume"};function mn(e){let t={};for(let n of Ie(e)){let i=he(n);if(!i)continue;let r=Q(i.property_type),o=pn[r];if(!o)continue;let s=[];for(let l of Ie(i.keyframe_list)){let p=he(l);if(!p)continue;let g=Math.max(0,Math.round(ue(p.time_offset,0))),y=Ie(p.values),F=typeof y[0]=="number"?y[0]:ue(p.value,NaN);if(!Number.isFinite(F))continue;let I=o==="volumeDb"?nt(F):F,x=Q(p.curveType).toLowerCase(),m=x.includes("bezier")?"bezier":x.includes("ease")?"ease":x.includes("hold")?"hold":"linear";s.push({offset:_e(g),value:I,interpolation:m})}s.length>0&&(s.sort((l,p)=>J(l.offset,p.offset)),t[o]=s)}return ct(t)?t:void 0}function un(e,t){if(!e)return[];let n=[];for(let[i,r]of Object.entries(e)){if(!r||r.length===0)continue;let o=nr[i];o&&n.push({id:qe(t),material_id:"",property_type:o,keyframe_list:r.map(s=>({id:qe(t),time_offset:Math.max(0,ve(s.offset)),values:[i==="volumeDb"?it(s.value):s.value],curveType:s.interpolation==="bezier"?"Bezier":s.interpolation==="ease"?"Ease":s.interpolation==="hold"?"Hold":"Line",graphID:"",left_control:{x:0,y:0},right_control:{x:0,y:0}}))})}return n}function ir(e,t){if(!t)return e;let n=new Map(Ye(t.keyframe_list).map(i=>[i.time_offset,i]));return{...t,keyframe_list:Ye(e.keyframe_list).map(i=>{let r=n.get(i.time_offset);if(!r)return i;let s=Q(r.curveType).toLowerCase().includes(Q(i.curveType).toLowerCase());return{...r,curveType:s?r.curveType:i.curveType,values:[Ie(i.values)[0],...Ie(r.values).slice(1)]}})}}function Wn(e){let t=he(e);if(!t)return;let n=Math.max(0,Math.min(1,ue(t.upper_left_x,0))),i=Math.max(0,Math.min(1,ue(t.upper_left_y,0))),r=Math.max(0,Math.min(1,1-ue(t.upper_right_x,1))),o=Math.max(0,Math.min(1,1-ue(t.lower_left_y,1))),s={left:Math.round(n*1e4)/1e4,right:Math.round(r*1e4)/1e4,top:Math.round(i*1e4)/1e4,bottom:Math.round(o*1e4)/1e4};return Le(s)?s:void 0}function St(e){let t=he(e);if(!t)return null;let n=Math.max(0,Math.round(ue(t.start,0))),i=Math.max(0,Math.round(ue(t.duration,0)));return i<=0?null:{startUs:n,durationUs:i}}function Ye(e){return Ie(e).map(he).filter(t=>t!==null)}function lt(e){return new Map(Ye(e).map(t=>[Q(t.id),t]))}var qn=[{key:"video_effects",category:"effect"},{key:"effects",category:"filter"},{key:"stickers",category:"sticker"},{key:"material_animations",category:"animation"},{key:"audio_effects",category:"audio_effect"},{key:"text_templates",category:"text_template"},{key:"hsl",category:"color"},{key:"filters",category:"filter"},{key:"plugin_effects",category:"effect"},{key:"color_curves",category:"color"}];function Yn(e,t){let n;if(typeof e=="string"){if(fn(e))throw new Kt(t?.filePath);try{let A=JSON.parse(e),a=he(A);if(!a)throw new Error("CapCut draft_content.json must be a JSON object");n=a}catch(A){throw A instanceof Kt?A:new Error(`Failed to parse CapCut draft_content.json: ${A instanceof Error?A.message:String(A)}`)}}else n=e;let i=null;if(typeof t?.metaInfo=="string")try{i=he(JSON.parse(t.metaInfo))}catch{i=null}else t?.metaInfo&&(i=t.metaInfo);let r=he(n.canvas_config),o=ue(r?.width,1920)||1920,s=ue(r?.height,1080)||1080,l=ue(n.fps,30)||30,p=mt(l),g=t?.name||Q(i?.draft_name)||Q(n.name)||t?.fallbackName||"CapCut Draft",y=he(n.materials)??{},F=new Map,I=new Map,x=new Map,m=[],c=new Map,T=new Map,h=new Map,u=new Map,v=new Map,_=[],L=new Map;for(let A of Ie(y.videos)){let a=he(A);if(!a)continue;let k=Q(a.id);if(!k)continue;F.set(k,a);let D=Q(a.path)||Q(a.media_path),B=Q(a.material_name)||(D?Ue(D):k),N=Q(a.type,"video").toLowerCase(),z=N==="photo"||N==="image"?"image":"video",X=Wn(a.crop);X&&u.set(k,X);let S=Q(a.reel_name)||Fe(D||B,_.length+1),f={id:k,name:B,path:D,reelName:S,mediaType:z,duration:_e(Math.max(1e6,ue(a.duration,0))),fps:ue(a.fps,0)>0?mt(ue(a.fps,0)):void 0,variableFrameRate:a.is_vfr===!0||a.variable_frame_rate===!0,colorSpace:Q(a.color_space)||void 0,sampleRate:ue(a.audio_sample_rate,ue(a.sample_rate,0))||void 0,width:ue(a.width,o)||o,height:ue(a.height,s)||s,hasVideo:!0,hasAudio:z==="video"};_.push(f),L.set(k,f)}for(let A of Ie(y.audios)){let a=he(A);if(!a)continue;let k=Q(a.id);if(!k)continue;I.set(k,a);let D=Q(a.path)||Q(a.media_path),B=Q(a.name)||Q(a.material_name)||(D?Ue(D):k),N=Q(a.reel_name)||Fe(D||B,_.length+1),z={id:k,name:B,path:D,reelName:N,mediaType:"audio",sampleRate:ue(a.audio_sample_rate,ue(a.sample_rate,0))||void 0,duration:_e(Math.max(1e6,ue(a.duration,0))),hasVideo:!1,hasAudio:!0};_.push(z),L.set(k,z)}for(let A of Ie(y.audio_fades)){let a=he(A);if(!a)continue;let k=Q(a.id);if(!k)continue;let D=Math.max(0,Math.round(ue(a.fade_in_duration,0))),B=Math.max(0,Math.round(ue(a.fade_out_duration,0)));(D>0||B>0)&&h.set(k,{...D>0?{fadeIn:_e(D)}:{},...B>0?{fadeOut:_e(B)}:{}})}for(let A of Ie(y.texts)){let a=he(A);if(!a)continue;let k=Q(a.id);k&&x.set(k,a)}for(let A of Ie(y.speeds)){let a=he(A);if(!a)continue;let k=Q(a.id),D=ue(a.speed,1);k&&D>0&&c.set(k,D),a.curve_speed&&m.push({category:"speed",feature:"CapCut speed curve",preservedIn:"capcut",message:`Speed material ${k} contains curve_speed. Other formats receive a constant speed.`})}for(let A of Ie(y.transitions)){let a=he(A);if(!a)continue;let k=Q(a.id);k&&T.set(k,{name:Q(a.name,"dissolve"),durationUs:ue(a.duration,5e5)})}for(let A of qn)for(let a of Ie(y[A.key])){let k=he(a);if(!k)continue;let D=Q(k.id);if(!D)continue;let B=Q(k.name)||Q(k.effect_name)||Q(k.title)||Q(k.category_name)||`CapCut ${A.category} (${D.slice(0,6)})`;v.set(D,{id:D,name:B,category:A.category,sourceFormat:"capcut",params:{...k},capcutBucket:A.key})}let d=[],w=[],b=[...Ie(y.time_marks),...Ie(n.time_marks)],O=new Set,$=new Set;for(let A=0;A<b.length;A++){let a=he(b[A]);if(!a)continue;let k=ue(a.time,ue(a.start,-1));if(k<0)continue;let D=JSON.stringify([k,a.title??a.name,a.note??a.content,a.duration,a.color]),B=Q(a.id),N=A>=Ie(y.time_marks).length;if(B?O.has(B):N&&$.has(D))continue;B&&O.add(B),N||$.add(D);let z=new Set(["blue","cyan","green","yellow","orange","red","pink","purple"]),X=Q(a.color,"blue").toLowerCase(),S=z.has(X)?X:"blue";w.push({id:B||`m-${A+1}`,name:Q(a.title)||Q(a.name,`Marker ${A+1}`),note:Q(a.note)||Q(a.content,""),time:_e(k),...typeof a.duration=="number"?{duration:_e(a.duration)}:{},color:S,origin:a.origin==="cutbridge-downgrade"||a.origin==="relink"?a.origin:"user"})}let R=[],U=0,P=0,E=0;for(let A of Ie(n.tracks)){let a=he(A);if(!a)continue;let k=Q(a.type).toLowerCase(),D=Q(a.id,`track-${d.length+1}`),B=Q(a.name),N=Ie(a.segments);if(k==="effect"||k==="filter"||k==="sticker"){for(let z of N){let X=he(z);if(!X)continue;let S=St(X.target_timerange);if(!S)continue;let f=Q(X.material_id),j=v.get(f)??{id:f||Q(X.id,`eff-${R.length+1}`),name:`${k==="sticker"?"Sticker":k==="filter"?"Filter":"Effect"} (${(f||"unknown").slice(0,8)})`,category:k==="sticker"?"sticker":k==="filter"?"filter":"effect",sourceFormat:"capcut"};R.push({startUs:S.startUs,endUs:S.startUs+S.durationUs,effect:{...j,capcutPlacement:{trackId:D,segmentId:Q(X.id),startUs:S.startUs,durationUs:S.durationUs}}})}continue}!["video","audio","text"].includes(k)&&N.length&&m.push({category:"tracks",feature:"Opaque CapCut track",preservedIn:"capcut",message:`Track ${D} (${k}) has ${N.length} segment(s) without an editable mapping.`});for(let z of Ye(N))for(let X of Ye(z.common_keyframes)){let S=Q(X.property_type),f=Ye(X.keyframe_list).some(M=>[M.left_control,M.right_control].some(j=>ue(he(j)?.x)||ue(he(j)?.y)));(!Object.hasOwn(pn,S)||f)&&m.push({category:"keyframes",feature:"CapCut keyframe data",preservedIn:"capcut",clipId:Q(z.id),message:`${z.id} ${S}: ${f?"curve handles":"unknown channel"} require the original draft.`})}if(k==="video"){let z=[];for(let S of N){let f=he(S);if(!f)continue;let M=St(f.target_timerange);if(!M)continue;let j=St(f.source_timerange)??{startUs:0,durationUs:M.durationUs},W=Q(f.material_id),Y=L.get(W),K=Ie(f.extra_material_refs).map(He=>Q(He)),q=ue(f.speed,1),ee=[],ne,ae;for(let He of K){let Xe=c.get(He);Xe!==void 0&&Xe>0&&(q=Xe);let at=T.get(He);at&&(ne={type:at.name,duration:_e(at.durationUs)});let Ft=h.get(He);Ft&&(ae=Ft);let Ot=v.get(He);Ot&&ee.push(Ot)}let se=he(f.clip),de=he(se?.scale),ge=he(se?.transform),be=he(se?.flip),ie={x:ue(ge?.x,0),y:ue(ge?.y,0),scaleX:ue(de?.x,1),scaleY:ue(de?.y,1),rotation:ue(se?.rotation,0),...be?.horizontal?{flipH:!0}:{},...be?.vertical?{flipV:!0}:{}},$e=Wn(se?.crop)??u.get(W),Ce=mn(f.common_keyframes),Ee=se?Math.max(0,Math.min(1,ue(se.alpha,1))):1,we=ue(f.volume,1),Oe=nt(we),Me=f.visible!==!1;z.push({id:Q(f.id,`v-${U}-${z.length+1}`),name:Y?.name??`Video Clip ${z.length+1}`,assetId:Y?.id,sourcePath:Y?.path,reelName:Y?.reelName??Fe(Y?.path||Y?.name||`v-${z.length+1}`),sourceIn:_e(j.startUs),sourceOut:_e(j.startUs+j.durationUs),timelineIn:_e(M.startUs),timelineOut:_e(M.startUs+M.durationUs),speed:q,volumeDb:Oe,opacity:Ee,enabled:Me,transform:ie,...$e?{crop:$e}:{},...Ce?{keyframes:Ce}:{},...ae?{audioFade:ae}:{},...ne?{transitionOut:ne}:{},...ee.length>0?{effects:ee}:{}})}let X=U===0?"video":"overlay";d.push({id:D,name:B||(U===0?"V1 Main":`V${U+1} Overlay`),kind:X,index:U,muted:a.attribute===1,clips:z}),U++;continue}if(k==="audio"){let z=[];for(let S of N){let f=he(S);if(!f)continue;let M=St(f.target_timerange);if(!M)continue;let j=St(f.source_timerange)??{startUs:0,durationUs:M.durationUs},W=Q(f.material_id),Y=L.get(W),K=Ie(f.extra_material_refs).map(de=>Q(de)),q=ue(f.speed,1),ee,ne=[];for(let de of K){let ge=c.get(de);ge!==void 0&&ge>0&&(q=ge);let be=h.get(de);be&&(ee=be);let ie=v.get(de);ie&&ne.push(ie)}let ae=mn(f.common_keyframes),se=ue(f.volume,1);z.push({id:Q(f.id,`a-${P}-${z.length+1}`),name:Y?.name??`Audio Clip ${z.length+1}`,assetId:Y?.id,sourcePath:Y?.path,reelName:Y?.reelName??Fe(Y?.path||Y?.name||`a-${z.length+1}`),sourceIn:_e(j.startUs),sourceOut:_e(j.startUs+j.durationUs),timelineIn:_e(M.startUs),timelineOut:_e(M.startUs+M.durationUs),speed:q,volumeDb:nt(se),opacity:1,enabled:f.visible!==!1,...ae?{keyframes:ae}:{},...ee?{audioFade:ee}:{},...ne.length>0?{effects:ne}:{}})}let X=tr(B,z,P);d.push({id:D,name:B||(X==="voiceover"?"A1 Voiceover":X==="bgm"?`A${P+1} BGM`:`A${P+1} Audio`),kind:X,index:P,muted:a.attribute===1,clips:z}),P++;continue}if(k==="text"){let z=[];for(let X of N){let S=he(X);if(!S)continue;let f=St(S.target_timerange);if(!f)continue;let M=Q(S.material_id),j=x.get(M),W=Gn(j?.content);if(!W.text)continue;let Y=he(S.clip),K=he(Y?.transform),q=Ie(S.extra_material_refs).map(ne=>Q(ne)),ee=[];for(let ne of q){let ae=v.get(ne);ae&&ee.push(ae)}z.push({id:Q(S.id,`t-${E}-${z.length+1}`),name:W.text.split(`
`)[0].slice(0,40),sourceIn:re(1e6),sourceOut:_e(f.durationUs),timelineIn:_e(f.startUs),timelineOut:_e(f.startUs+f.durationUs),speed:1,volumeDb:0,opacity:Y?Math.max(0,Math.min(1,ue(Y.alpha,1))):1,enabled:S.visible!==!1,text:W.text,...Q(S.id)?{metadata:{dialogueId:Q(S.id)}}:{},keyframes:mn(S.common_keyframes),textStyle:{...W.fontSize!==void 0?{fontSize:W.fontSize}:{},...W.color?{color:W.color}:{},...W.bold!==void 0?{bold:W.bold}:{},...K&&typeof K.y=="number"?{positionY:K.y}:{}},...ee.length>0?{effects:ee}:{}})}z.length>0&&(d.push({id:D,name:B||(E===0?"T1 Subtitles":`T${E+1} Text`),kind:"subtitle",index:E,clips:z}),E++)}}let G=d.find(A=>A.kind==="video");for(let A of R){let a=!1;if(G)for(let k of G.clips){let D=ve(k.timelineIn),B=ve(k.timelineOut);if(A.startUs<B&&A.endUs>D){k.effects=k.effects??[],k.effects.push(A.effect),a=!0;break}}!a&&!w.some(k=>k.id===`eff-marker-${A.effect.id}`)&&(m.push({category:"effects",feature:"Unattached CapCut effect",preservedIn:"capcut",message:`Standalone ${A.effect.name} has no overlapping primary clip and is represented by a marker.`}),w.push({id:`eff-marker-${A.effect.id}`,name:`[CapCut ${A.effect.category}] ${A.effect.name}`,note:`Track-level CapCut ${A.effect.category} from ${(A.startUs/1e6).toFixed(2)}s to ${(A.endUs/1e6).toFixed(2)}s`,time:_e(A.startUs),duration:_e(Math.max(0,A.endUs-A.startUs)),color:"yellow",origin:"user"}))}return typeof n.duration=="number"&&Number.isSafeInteger(n.duration)&&Ge(d,_e(n.duration)),{schemaVersion:"1.0",id:Q(n.id,Q(i?.draft_id,sn().toUpperCase())),name:g,sourceFormat:"capcut",importWarnings:m,fps:p,width:o,height:s,audioSampleRate:48e3,assets:_,tracks:d,markers:w,metadata:{...t?.filePath?{originalFilePath:t.filePath}:{},capcutVersion:Q(n.new_version,"110.0.0"),capcutDraft:n}}}function qe(e){return e().replace(/-/g,"")}function rr(e){if(!e)return[1,1,1];let t=e.replace(/^#/,"");if(t.length!==6)return[1,1,1];let n=parseInt(t.slice(0,2),16)/255,i=parseInt(t.slice(2,4),16)/255,r=parseInt(t.slice(4,6),16)/255;return[n,i,r].some(o=>!Number.isFinite(o))?[1,1,1]:[n,i,r]}function Jn(e,t){let n=t?.idGen??(()=>sn()),i=he(e.metadata?.capcutDraft),r=he(i?.materials),o=lt(i?.tracks),s=lt(Ye(i?.tracks).flatMap(S=>Ye(S.segments))),l=lt(r?.videos),p=lt(r?.audios),g=lt(r?.texts),y=lt([...Ye(i?.time_marks),...Ye(r?.time_marks)]),F=lt(r?.speeds),I=lt(r?.transitions),x=lt(r?.audio_fades),m=new Map(qn.map(({key:S})=>[S,lt(r?.[S])])),c=new Set([...m.values()].flatMap(S=>[...S.keys()])),T=new Set;function h(S){return Ie(s.get(S.id)?.extra_material_refs).map(f=>Q(f))}function u(S){let f=h(S).filter(M=>!F.has(M)&&!I.has(M)&&!x.has(M)&&!c.has(M));for(let M of S.effects??[]){if(M.sourceFormat!=="capcut")continue;let j=m.get(M.capcutBucket??"");if(j&&M.params){let W={...M.params,id:M.id};j.set(M.id,typeof M.params.name=="string"?{...W,name:M.name}:W)}M.capcutPlacement&&s.has(M.capcutPlacement.segmentId)?T.add(M.capcutPlacement.segmentId):j?.has(M.id)&&f.push(M.id)}return f}let v=ve(Pe(e)),_=Math.round(Ne(e.fps)*1e3)/1e3,L=[],d=[],w=[],b=[],O=[],$=[];function R(S,f){let M=h(S).map(W=>F.get(W)).find(Boolean);if(M&&ue(M.speed,1)===f)return Q(M.id);let j=qe(n);return O.push({curve_speed:null,id:j,mode:0,speed:f,type:"speed"}),j}function U(S){let f=S.audioFade;if(!Ke(f)||!f)return null;let M=h(S).map(W=>x.get(W)).find(Boolean);if(M&&ue(M.fade_in_duration)===(f.fadeIn?ve(f.fadeIn):0)&&ue(M.fade_out_duration)===(f.fadeOut?ve(f.fadeOut):0))return Q(M.id);let j=qe(n);return w.push({id:j,type:"audio_fade",fade_in_duration:f.fadeIn?Math.max(0,ve(f.fadeIn)):0,fade_out_duration:f.fadeOut?Math.max(0,ve(f.fadeOut)):0}),j}function P(S){let f=S?.left??0,M=S?.right??0,j=S?.top??0,W=S?.bottom??0;return{upper_left_x:f,upper_left_y:j,upper_right_x:Math.max(f,1-M),upper_right_y:j,lower_left_x:f,lower_left_y:Math.max(j,1-W),lower_right_x:Math.max(f,1-M),lower_right_y:Math.max(j,1-W)}}let E=new Map,G=new Map;function A(S){if(S.assetId&&E.has(S.assetId))return E.get(S.assetId);let f=S.assetId||S.sourcePath||S.name;if(G.has(`v:${f}`))return G.get(`v:${f}`);let M=e.assets.find(K=>K.id===S.assetId),j=l.get(S.assetId??""),W=j?Q(j.id):qe(n),Y=Math.max(ve(S.sourceOut),M?ve(M.duration):0,1e6);return L.push({audio_fade:null,category_id:"",category_name:"local",check_flag:63487,crop:P(S.crop),crop_ratio:"free",crop_scale:1,...j,duration:Y,height:M?.height??e.height,id:W,local_material_id:j?.local_material_id??"",material_id:j?.material_id??W,material_name:M?.name??S.name,media_path:j?.media_path?S.sourcePath??M?.path:"",path:S.sourcePath??M?.path??"",reel_name:S.reelName??M?.reelName??Fe(S.sourcePath||S.name),type:M?.mediaType==="image"?"photo":"video",width:M?.width??e.width}),S.assetId&&E.set(S.assetId,W),G.set(`v:${f}`,W),W}function a(S){if(S.assetId&&E.has(S.assetId))return E.get(S.assetId);let f=S.assetId||S.sourcePath||S.name;if(G.has(`a:${f}`))return G.get(`a:${f}`);let M=e.assets.find(K=>K.id===S.assetId),j=p.get(S.assetId??""),W=j?Q(j.id):qe(n),Y=Math.max(ve(S.sourceOut),M?ve(M.duration):0,1e6);return d.push({app_id:0,category_id:"",category_name:"local",check_flag:1,...j,duration:Y,id:W,local_material_id:j?.local_material_id??"",music_id:j?.music_id??"",name:M?.name??S.name,path:S.sourcePath??M?.path??"",type:j?.type??"extract_music"}),S.assetId&&E.set(S.assetId,W),G.set(`a:${f}`,W),W}let k=[],D=0;for(let S of e.tracks){if(S.kind==="video"||S.kind==="overlay"){let f=[];for(let M of S.clips){let j=A(M),W=M.speed>0?M.speed:1,K=[R(M,W),...u(M)];if(M.transitionOut){let ie=h(M).map(Ee=>I.get(Ee)).find(Boolean),$e=ie&&ie.name===M.transitionOut.type&&ie.duration===ve(M.transitionOut.duration),Ce=$e?Q(ie.id):qe(n);$e||$.push({id:Ce,name:M.transitionOut.type,duration:Math.max(1,ve(M.transitionOut.duration)),type:"transition",is_overlap:!0}),K.push(Ce)}let q=U(M);q&&K.push(q);let ee=ve(M.timelineIn),ne=Math.max(1,ve(M.timelineOut)-ee),ae=ve(M.sourceIn),se=ve(M.sourceOut)-ae,de=se>0?se:Math.max(1,ve(Be(_e(ne),W))),ge=L.find(ie=>ie.id===j);ge&&typeof ge.duration=="number"&&ae+de>ge.duration&&(ge.duration=ae+de);let be=M.transform;f.push({enable_adjust:!0,enable_color_correct_adjust:!1,enable_color_curves:!0,enable_color_match_adjust:!1,enable_color_wheels:!0,enable_lut:!0,enable_smart_color_adjust:!1,last_nonzero_volume:it(M.volumeDb),reverse:!1,track_attribute:S.muted?1:0,track_render_index:D,visible:M.enabled,id:s.has(M.id)?M.id:qe(n),material_id:j,target_timerange:{start:ee,duration:ne},source_timerange:{start:ae,duration:de},common_keyframes:un(M.keyframes,n),keyframe_refs:[],speed:W,volume:it(M.volumeDb),extra_material_refs:K,is_tone_modify:!1,clip:{alpha:M.opacity,...Le(M.crop)?{crop:P(M.crop)}:{},flip:{horizontal:!!be?.flipH,vertical:!!be?.flipV},rotation:be?.rotation??0,scale:{x:be?.scaleX??1,y:be?.scaleY??1},transform:{x:be?.x??0,y:be?.y??0}},uniform_scale:{on:!0,value:be?.scaleX??1},hdr_settings:{intensity:1,mode:1,nits:1e3},render_index:D})}k.push({attribute:S.muted?1:0,flag:0,id:o.has(S.id)?S.id:qe(n),is_default_name:S.index===0,name:S.name,segments:f,type:"video"}),D++;continue}if(S.kind==="audio"||S.kind==="voiceover"||S.kind==="bgm"){let f=[];for(let M of S.clips){let j=a(M),W=M.speed>0?M.speed:1,Y=R(M,W),K=ve(M.timelineIn),q=Math.max(1,ve(M.timelineOut)-K),ee=ve(M.sourceIn),ne=ve(M.sourceOut)-ee,ae=ne>0?ne:q,se=d.find(be=>be.id===j);se&&typeof se.duration=="number"&&ee+ae>se.duration&&(se.duration=ee+ae);let de=[Y,...u(M)],ge=U(M);ge&&de.push(ge),f.push({id:s.has(M.id)?M.id:qe(n),material_id:j,target_timerange:{start:K,duration:q},source_timerange:{start:ee,duration:ae},speed:W,volume:it(M.volumeDb),last_nonzero_volume:it(M.volumeDb),visible:M.enabled,extra_material_refs:de,common_keyframes:un(M.keyframes,n),keyframe_refs:[],render_index:0})}k.push({attribute:S.muted?1:0,flag:0,id:o.has(S.id)?S.id:qe(n),is_default_name:!1,name:S.name,segments:f,type:"audio"});continue}if(S.kind==="subtitle"){let f=[];for(let M of S.clips){let j=(M.text??"").trim();if(!j)continue;let W=g.get(Q(s.get(M.id)?.material_id)),Y=W&&!b.some(se=>se.id===W.id)?Q(W.id):qe(n),K=Gn(W?.content),q=W&&K.text===j&&K.fontSize===M.textStyle?.fontSize&&K.color===M.textStyle?.color&&K.bold===M.textStyle?.bold,ee=rr(M.textStyle?.color);b.push({id:Y,type:"text",content:q?W.content:JSON.stringify({text:j,styles:[{range:[0,Array.from(j).length],size:M.textStyle?.fontSize??8,bold:M.textStyle?.bold??!0,italic:!1,underline:!1,fill:{alpha:1,content:{render_type:"solid",solid:{alpha:1,color:ee}}},strokes:[]}]}),typesetting:0,alignment:1,letter_spacing:0,line_spacing:.02,line_feed:1,line_max_width:.9,force_apply_line_max_width:!1,check_flag:7,...q?{...W,id:Y}:{},global_alpha:M.opacity});let ne=ve(M.timelineIn),ae=Math.max(1,ve(M.timelineOut)-ne);f.push({id:s.has(M.id)?M.id:qe(n),material_id:Y,target_timerange:{start:ne,duration:ae},visible:M.enabled,extra_material_refs:u(M),common_keyframes:un(M.keyframes,n),render_index:100+D,clip:{alpha:M.opacity,rotation:0,scale:{x:1,y:1},transform:{x:0,y:M.textStyle?.positionY??-.68},flip:{horizontal:!1,vertical:!1}}})}f.length>0&&k.push({attribute:0,flag:0,id:o.has(S.id)?S.id:qe(n),is_default_name:!1,name:S.name||"Caption",segments:f,type:"text"})}}for(let S of k){let f=o.get(Q(S.id));f&&Object.assign(S,{...f,...S});for(let M of Ye(S.segments)){let j=s.get(Q(M.id));if(!j)continue;let W={...M,...j};for(let ne of["target_timerange","source_timerange","speed","volume","visible","material_id"])ne in M&&(W[ne]=M[ne]);M.clip&&(W.clip={...he(j.clip),...he(M.clip)});let Y=Ye(j.common_keyframes),K=Ye(M.common_keyframes);W.common_keyframes=[...Y.filter(ne=>!Object.hasOwn(pn,Q(ne.property_type))),...K.map(ne=>ir(ne,Y.find(ae=>ae.property_type===ne.property_type)))];let q=[...Ie(M.extra_material_refs)],ee=Ie(j.extra_material_refs).filter(ne=>{let ae=q.indexOf(ne);return ae<0?!1:(q.splice(ae,1),!0)});W.extra_material_refs=[...ee,...q],Object.assign(M,W)}}for(let S of o.values()){if(["video","audio","text"].includes(Q(S.type)))continue;if(!["effect","filter","sticker"].includes(Q(S.type))){k.push(S);continue}let f=Ye(S.segments).filter(M=>T.has(Q(M.id))||e.markers.some(j=>j.id===`eff-marker-${M.material_id}`));f.length&&k.push({...S,segments:f})}let B=e.markers.map(S=>({...y.get(S.id),duration:S.duration?ve(S.duration):void 0,id:S.id,title:S.name,note:S.note,time:ve(S.time),color:S.color,origin:S.origin??"user"})),N=i?e.id:n().toUpperCase(),z={color_space:0,config:{adjust_max_index:1,attachment_info:[],combination_max_index:1,export_range:null,extract_audio_last_index:1,lyrics_recognition_id:"",lyrics_sync:!0,lyrics_taskinfo:[],maintrack_adsorb:!0,material_save_mode:0,multi_language_current:"none",multi_language_list:[],multi_language_main:"none",multi_language_mode:"none",original_sound_last_index:1,record_audio_last_index:1,sticker_max_index:1,subtitle_keywords_config:null,subtitle_recognition_id:"",subtitle_sync:!0,subtitle_taskinfo:[],system_font_list:[],video_mute:!1,zoom_info_params:null},cover:null,create_time:0,extra_info:null,free_render_index_mode_on:!1,group_container:null,keyframe_graph_list:[],keyframes:{adjusts:[],audios:[],effects:[],filters:[],handwrites:[],stickers:[],texts:[],videos:[]},last_modified_platform:{app_id:3704,app_source:"lv",app_version:"5.9.0",os:"mac"},platform:{app_id:3704,app_source:"lv",app_version:"5.9.0",os:"mac"},mutable_config:null,new_version:"110.0.0",relationships:[],render_index_track_mode_on:!1,retouch_cover:null,source:"default",static_cover_image_path:"",update_time:0,version:36e4,...i,canvas_config:{ratio:"original",...he(i?.canvas_config),width:e.width,height:e.height},duration:v,fps:_,id:N,materials:{ai_translates:[],audio_balances:[],audio_effects:[],audio_track_indexes:[],beats:[],canvases:[],chromas:[],color_curves:[],digital_humans:[],drafts:[],effects:[],flowers:[],green_screens:[],handwrites:[],hsl:[],images:[],log_color_wheels:[],loudnesses:[],manual_deformations:[],masks:[],material_animations:[],material_colors:[],multi_language_refs:[],placeholders:[],plugin_effects:[],primary_color_wheels:[],realtime_denoises:[],shapes:[],smart_crops:[],smart_relights:[],sound_channel_mappings:[],stickers:[],tail_leaders:[],text_templates:[],video_effects:[],video_trackings:[],vocal_beautifys:[],vocal_separations:[],...r,...Object.fromEntries([...m].map(([S,f])=>[S,[...f.values()]])),audio_fades:[...x.values(),...w],audios:d,speeds:[...F.values(),...O],texts:b,time_marks:B,transitions:[...I.values(),...$],videos:L},name:e.name,time_marks:null,tracks:k},X={cloud_package_completed_time:"",draft_cloud_capcut_purchase_info:"",draft_cloud_last_action_download:!1,draft_cloud_materials:[],draft_cloud_purchase_info:"",draft_cloud_template_id:"",draft_cloud_tutorial_info:"",draft_cloud_videocut_purchase_info:"",draft_cover:"",draft_deeplink_url:"",draft_enterprise_info:{draft_enterprise_extra:"",draft_enterprise_id:"",draft_enterprise_name:"",enterprise_material:[]},draft_fold_path:"",draft_id:N,draft_is_ai_packaging_used:!1,draft_is_ai_shorts:!1,draft_is_ai_translate:!1,draft_is_article_video_draft:!1,draft_is_from_deeplink:"false",draft_is_invisible:!1,draft_materials:[0,1,2,3,6,7,8].map(S=>({type:S,value:[]})),draft_materials_copied_info:[],draft_name:e.name,draft_new_version:"",draft_removable_storage_device:"",draft_root_path:"",draft_segment_extra_info:[],draft_type:"",tm_draft_cloud_completed:"",tm_draft_cloud_modified:0,tm_draft_removed:0,tm_duration:v};return{draftContent:z,draftMetaInfo:X}}function ar(e){return/[",\r\n]/.test(e)?`"${e.replace(/"/g,'""')}"`:e}function sr(e){switch(e){case"yellow":return"Yellow";case"red":return"Red";case"green":return"Green";case"cyan":return"Cyan";case"orange":return"Sand";case"pink":return"Pink";case"purple":return"Purple";default:return"Blue"}}function gn(e){let t=e.fps,n=ce(1,t),r=[["#","Record In","Record Out","Color","Name","Notes"].join(",")],o=[...e.markers].sort((s,l)=>J(s.time,l.time));for(let s=0;s<o.length;s++){let l=o[s],p=oe(l.time,t),g=l.duration&&J(l.duration,n)>0?l.duration:n,y=oe(le(l.time,g),t),F=[String(s+1),p,y,sr(l.color),l.name,l.note||""].map(ar);r.push(F.join(","))}return`${r.join(`
`)}
`}function or(e){let t=e.toLowerCase();return t.includes("yellow")?"yellow":t.includes("red")||t.includes("rose")?"red":t.includes("green")||t.includes("mint")?"green":t.includes("cyan")||t.includes("sky")?"cyan":t.includes("pink")||t.includes("fuchsia")?"pink":t.includes("purple")||t.includes("lavender")?"purple":t.includes("sand")||t.includes("lemon")||t.includes("orange")?"orange":"blue"}function cr(e){switch(e){case"yellow":return"ResolveColorYellow";case"red":return"ResolveColorRed";case"green":return"ResolveColorGreen";case"cyan":return"ResolveColorCyan";case"pink":return"ResolveColorPink";case"purple":return"ResolveColorPurple";case"orange":return"ResolveColorSand";default:return"ResolveColorBlue"}}function Zn(e,t){let n=e.replace(/^\uFEFF/,"").replace(/\r\n/g,`
`).split(`
`),i=t?.name||"EDL Timeline",r=t?.fps?.dropFrame??!1;for(let $ of n){let R=$.trim();if(/^TITLE:/i.test(R)){let U=R.replace(/^TITLE:\s*/i,"").trim();U&&(i=U)}else/^FCM:\s*DROP\s*FRAME/i.test(R)?r=!0:/^FCM:\s*NON-DROP\s*FRAME/i.test(R)&&(r=!1)}let o=e.match(/^\* CUTBRIDGE FPS: ([1-9]\d{0,6})\/([1-9]\d{0,6})\s*$/m),s=t?.fps??(o&&{num:Number(o[1]),den:Number(o[2])}),l=s?{...s,dropFrame:r}:r?{num:3e4,den:1001,dropFrame:!0}:{num:30,den:1,dropFrame:!1},p=Ne(l),g=/^\* CUTBRIDGE MARKERS ONLY\s*$/m.test(e),y=[],F=[],I=[],x=new Map,m=null,c=!1,T,h=/^(\d{3,})\s+(\S+)\s+(V\d*|A\d*(?:\/V)?|AA(?:\/V)?|B)\s+(C|D|W\d+)\s+(?:(\d{3})\s+)?(\d{2}:\d{2}:\d{2}[:;]\d{2})\s+(\d{2}:\d{2}:\d{2}[:;]\d{2})\s+(\d{2}:\d{2}:\d{2}[:;]\d{2})\s+(\d{2}:\d{2}:\d{2}[:;]\d{2})/,u=/^M2\s+(\S+)\s+([0-9.]+)\s+(\d{2}:\d{2}:\d{2}[:;]\d{2})/;for(let $ of n){let R=$.trim();if(!R||/^TITLE:/i.test(R)||/^FCM:/i.test(R))continue;let U=R.match(h);if(U){let A=U[1],a=U[2],k=U[3],D=U[4],B=U[5]?Number(U[5]):0,N=ze(U[6],l),z=ze(U[7],l),X=ze(U[8],l),S=ze(U[9],l),f={id:`edl-${A}`,name:a==="AX"||a==="BL"?`Event ${A}`:a,...a!=="AX"&&a!=="BL"?{reelName:a}:{},sourceIn:N,sourceOut:z,timelineIn:X,timelineOut:S,speed:1,volumeDb:0,opacity:1,enabled:!0,...D==="D"&&B>0?{transitionIn:{type:"dissolve",duration:ce(B,l)}}:{}},M=[];(k.startsWith("V")||k.includes("/V")||k==="B")&&M.push(k.startsWith("V")&&k.length>1?k:"V1"),k.startsWith("AA")||k==="B"?M.push("A1","A2"):k.startsWith("A")&&M.push("A"+(k.match(/\d+/)?.[0]??"1")),c=M[0].startsWith("A"),T={clip:f,channels:M},g||y.push(T),m=f;continue}let P=R.match(/^\* CUTBRIDGE TRACK: ([VA][1-9]\d{0,4}) (video|overlay|audio|voiceover|bgm)$/);if(P&&T){T.channels=[P[1]],T.kind=P[2];continue}let E=R.match(/^AUD\s+([1-9][\d\s]*)$/i);if(E&&T){for(let A of E[1].trim().split(/\s+/))T.channels.includes("A"+A)||T.channels.push("A"+A);continue}let G=R.match(u);if(G&&m){let A=Number(G[2]);Number.isFinite(A)&&A>0&&p>0&&(m.speed=Math.round(A/p*1e4)/1e4);continue}if(/^\*\s*FROM CLIP NAME:/i.test(R)&&m){let A=R.replace(/^\*\s*FROM CLIP NAME:\s*/i,"").trim();A&&(m.name=A);continue}if(/^\*\s*SOURCE FILE:/i.test(R)&&m){let A=R.replace(/^\*\s*SOURCE FILE:\s*/i,"").trim();if(A){m.sourcePath=A;let a=x.get(A);a||(a={id:`asset-${I.length+1}`,name:Ue(A)||m.name,path:A,reelName:m.reelName??dn(A,I.length+1),mediaType:c?"audio":"video",duration:m.sourceOut,hasVideo:!c,hasAudio:!0},I.push(a),x.set(A,a)),c||(a.mediaType="video",a.hasVideo=!0),J(m.sourceOut,a.duration)>0&&(a.duration=m.sourceOut),m.assetId=a.id}continue}if(R.includes("|C:")&&R.includes("|M:")){let A=R.match(/\|C:([^|]+)/),a=R.match(/\|M:([^|]+)/),k=R.match(/\|D:(\d+)/),D=R.match(/\|N:([^|]+)/),B=R.match(/^(\d{2}:\d{2}:\d{2}[:;]\d{2})/),N=a?a[1].trim():`Marker ${F.length+1}`,z=B?ze(B[1],l):m?m.timelineIn:re(l.num),X=R.slice(0,R.indexOf("|C:")).replace(/^\*?\s*/,"").trim();F.push({id:`m-${F.length+1}`,name:N,note:D?D[1].trim():B?"":X,time:z,...k?{duration:ce(Math.max(1,Number(k[1])),l)}:{},color:or(A?A[1].trim():"Blue"),origin:N.startsWith("[CutBridge]")?"cutbridge-downgrade":"user"})}}let v=new Map,_=new Set;for(let $ of y)for(let R of $.channels){let U=Number(R.slice(1))-1,P=v.get(R)??{id:R.toLowerCase(),name:R,kind:$.kind??(R[0]==="A"?"audio":U===0?"video":"overlay"),index:U,clips:[]};v.set(R,P);let E=$.clip.id;_.has(E)&&(E+="-"+R+"-"+P.clips.length),_.add(E),P.clips.push({...$.clip,id:E})}let L=Array.from(v.values()).sort(($,R)=>Number($.id.startsWith("a"))-Number(R.id.startsWith("a"))||$.index-R.index),d=e.match(/^\* CUTBRIDGE START: (\d\d:\d\d:\d\d[:;]\d\d)\s*$/m),w=ze("01:00:00:00",l),b=d?ze(d[1],l):y.length&&y.every(({clip:$})=>J($.timelineIn,w)>=0)?w:re(l.num),O=oe(b,l);for(let $ of L)for(let R of $.clips)R.timelineIn=te(R.timelineIn,b),R.timelineOut=te(R.timelineOut,b);for(let $ of F)J($.time,b)>=0&&($.time=te($.time,b));return{schemaVersion:"1.0",id:`edl-${Date.now()}`,name:i,sourceFormat:"edl",fps:l,width:1920,height:1080,startTimecode:O,assets:I,tracks:L,markers:F}}var Ht=e=>e.replace(/[\u0000-\u001f\u007f]+/g," ").replace(/\|/g,"/").trim();function lr(e,t,n){return["TITLE: "+Ht(e),"FCM: "+(t.dropFrame?"DROP FRAME":"NON-DROP FRAME"),"* CUTBRIDGE FPS: "+t.num+"/"+t.den,"* CUTBRIDGE START: "+n]}function dr(e,t){return"|C:"+cr(e.color)+" |M:"+Ht(e.name)+" |D:"+t}function Qn(e){let t=e.fps,n=ze(e.startTimecode||"00:00:00:00",t),i=[...lr(e.name,t,oe(n,t)),""],r=l=>oe(le(n,l),t),o=[],s=new Set;for(let l of[...e.tracks].sort((p,g)=>+(p.kind==="overlay")-+(g.kind==="overlay"))){if(l.kind==="subtitle")continue;let p=l.kind==="video"||l.kind==="overlay"?"V":"A",g=l.index+1;for(;s.has(p+g);)g++;let y=p+g;s.add(y);for(let F of l.clips)o.push({clip:F,key:y,kind:l.kind})}o.sort((l,p)=>J(l.clip.timelineIn,p.clip.timelineIn));for(let[l,{clip:p,key:g,kind:y}]of o.entries()){let F=String(l+1).padStart(3,"0"),I=dn(p.reelName||p.sourcePath||p.name,l+1),x=g[0]==="V"?"V":g==="A1"?"A":g,m=p.transitionIn?"D    "+String(Math.max(1,pe(p.transitionIn.duration,t))).padStart(3,"0"):"C       ",c=oe(p.sourceIn,t);if(i.push([F+" ",I.padEnd(8),x.padEnd(5),m,c,oe(p.sourceOut,t),r(p.timelineIn),r(p.timelineOut)].join(" ")),p.speed&&Math.abs(p.speed-1)>.001){let T=(Ne(t)*p.speed).toFixed(1).padStart(5,"0");i.push("M2   "+I.padEnd(8)+" "+T+"                "+c)}i.push("* CUTBRIDGE TRACK: "+g+" "+y,"* FROM CLIP NAME: "+Ht(p.name)),p.sourcePath&&i.push("* SOURCE FILE: "+p.sourcePath.replace(/[\r\n]/g," ")),i.push("")}for(let l of e.markers){let p=l.duration?Math.max(1,pe(l.duration,t)):1;i.push(r(l.time)+" "+dr(l,p)+(l.note?" |N:"+Ht(l.note):""))}return i.join(`
`).trimEnd()+`
`}var Je=e=>typeof e=="object"&&e!==null&&!Array.isArray(e)?e:{},mr=e=>"local-"+Dn("sha256").update(JSON.stringify(e)).digest("hex").slice(0,24),Mt=e=>[ve(e.timelineIn),ve(e.timelineOut)];function Xt(e){let t=Je(e.metadata?.dialogue),n=Je(e.metadata?.manifestSubtitle),i=n.dialogue_id??t.dialogueId??e.metadata?.dialogueId;if(!(typeof i!="string"||!i.trim()||t.identity==="local"||i.startsWith("local-")))return{dialogueId:i,speaker:e.textStyle?.speaker||String(t.speaker??"narrator"),semanticRevision:Number(t.semanticRevision??n.semantic_revision??1)}}function ei(e,t){let n=Je(Je(e.metadata?.manifest).dialogues),i=new Map,r=new Set,o=[],s=t.map(p=>({clip:p,range:Mt(p)}));for(let p of gt(e)){let[g,y]=Mt(p),F=p.text.trim(),I=Je(p.metadata?.manifestSubtitle),x=Je(p.metadata?.dialogue),m=I.dialogue_id??x.dialogueId??p.metadata?.dialogueId,c=typeof m=="string"&&m.trim()&&x.identity!=="local",T=typeof m=="string"&&m.trim()?m:mr([p.id,F,g,y]);if(r.has(T))throw new Error("Duplicate dialogue ID: "+T);r.add(T);let h=p.textStyle?.speaker||String(x.speaker??"narrator"),u={dialogueId:T,text:F,speaker:h,startUs:g,endUs:y,segments:[],semanticRevision:Number(x.semanticRevision??I.semantic_revision??1),...c?{}:{identity:"local"},...Array.isArray(x.parents)?{parents:x.parents}:{}};o.push(u);let v=s.filter(({range:[_,L]})=>_<y&&L>g);for(let[_,{clip:L,range:[d,w]}]of v.entries()){let b=Math.max(g,d),O=Math.min(y,w),$=Je(p.metadata?.fragments),R=Je($[L.id]),U=v.length>1||b!==g||O!==y,P={...I,...R,start_s:Math.max(H(L.timelineIn),b/1e6),end_s:Math.min(H(L.timelineOut),O/1e6),text:F,...U||c||I.dialogue_id?{dialogue_id:T}:{},...U||I.fragment_index!==void 0?{fragment_index:_}:{},...p.textStyle?.speaker?{speaker:p.textStyle.speaker}:{},...p.textStyle?.language?{language:p.textStyle.language}:{}},E=i.get(L)??[];if(E.push(P),i.set(L,E),!L.assetId||L.speedPoints?.length||L.speed<=0)continue;let G=ve(L.sourceIn),A=ve(L.sourceOut),a=D=>Math.min(A,G+Math.round((D-d)*L.speed));if(a(O)<=a(b))continue;let k=Array.isArray(x.segments)?x.segments.find(D=>Je(D).clipId===L.id):void 0;u.segments.push({clipId:L.id,assetId:String(Je(k).assetId??L.assetId),timelineUs:[b,O],sourceUs:[a(b),a(O)]})}}return{dialogues:{schema:"cutbridge.dialogues.v1",projectId:String(n.projectId??e.metadata?.project_id??e.id),revision:String(n.revision??"1"),fps:e.fps,durationUs:ve(Pe(e)),cues:o},subtitles:i}}function ti(e,t){let n=new Map,i=[];for(let s of t){let l=Je(s.metadata?.manifestSubtitle).dialogue_id;if(typeof l!="string"||!l.trim()){i.push(s);continue}let p=n.get(l)??[];p.push(s),n.set(l,p)}let r=[];function o(s,l,p,g,y,F){if(!Number.isSafeInteger(p)||!Number.isSafeInteger(g)||p<0||g<=p||!y.trim())throw new Error("Invalid dialogue interval: "+s);let I=Object.create(null);for(let m of l){let[c,T]=Mt(m);if(c<p||T>g||y!==m.text||m.textStyle?.speaker&&F?.speaker&&m.textStyle.speaker!==F.speaker)throw new Error("Dialogue differs from its displayed fragments: "+s);I[String(m.metadata?.shotId)]=m.metadata?.manifestSubtitle}let x=l[0];r.push({id:s,name:y.slice(0,40),text:y,timelineIn:_e(p),timelineOut:_e(g),sourceIn:_e(0),sourceOut:_e(g-p),speed:1,volumeDb:0,opacity:1,enabled:!0,textStyle:x?.textStyle,metadata:{manifestSubtitle:x?.metadata?.manifestSubtitle,fragments:I,dialogue:F??{dialogueId:s}}})}if(e!==void 0){let s=Je(e);if(s.schema!=="cutbridge.dialogues.v1"||!Array.isArray(s.cues))throw new Error("Expected cutbridge.dialogues.v1");let l=new Set;for(let p of s.cues){let g=Je(p),y=g.dialogueId;if(typeof y!="string"||!y.trim()||l.has(y)||typeof g.text!="string")throw new Error("Invalid or duplicate dialogue ID.");l.add(y);let F=n.get(y)??[];if(!F.length){let I=i.findIndex(x=>Mt(x)[0]===g.startUs&&Mt(x)[1]===g.endUs&&x.text===g.text);I>=0&&F.push(...i.splice(I,1))}o(y,F,Number(g.startUs),Number(g.endUs),g.text,g),n.delete(y)}if(n.size||i.length)throw new Error("Display subtitles are missing from dialogues.v1.")}for(let[s,l]of n){let p=l.map(Mt).sort((y,F)=>y[0]-F[0]),g=p[0][1];for(let y of p){if(y[0]>g)throw new Error("Discontinuous dialogue needs a complete dialogues.v1 cue: "+s);g=Math.max(g,y[1])}o(s,l,p[0][0],g,l[0].text)}return[...r,...i].sort((s,l)=>H(s.timelineIn)-H(l.timelineIn))}var ii=e=>[...e].sort((t,n)=>J(t.offset,n.offset));function ni(e,t){let n=ii(e),i=0;return r=>{if(!n.length)return{value:t};for(;n[i+1]&&J(n[i+1].offset,r)<=0;)i++;let o=n[i],s=n[i+1],l=o.interpolation??"linear";if(!s||J(r,o.offset)<=0||l==="hold")return{value:o.value,interpolation:l};let p=(H(r)-H(o.offset))/(H(s.offset)-H(o.offset));return{value:o.value+(s.value-o.value)*p,interpolation:l,approximate:l!=="linear"}}}function At(e,t,n,i){let r=ii([...e,...t]).filter((l,p,g)=>!p||J(l.offset,g[p-1].offset)!==0),o=ni(e,n),s=ni(t,i);return r.map(({offset:l,interpolation:p})=>({offset:l,x:o(l).value,y:s(l).value,interpolation:p}))}function Vt(e){return e.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g,(t,n)=>{switch(n){case"amp":return"&";case"lt":return"<";case"gt":return">";case"quot":return'"';case"apos":return"'";default:{if(n.startsWith("#x")||n.startsWith("#X")){let i=parseInt(n.slice(2),16);return Number.isFinite(i)?String.fromCodePoint(i):t}if(n.startsWith("#")){let i=parseInt(n.slice(1),10);return Number.isFinite(i)?String.fromCodePoint(i):t}return t}}})}function ur(e){return e.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;")}function ri(e){return e.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")}function It(e){let t=e.replace(/^\uFEFF/,""),n=t.length,i=0,r=[],o=null;function s(){for(;i<n&&/\s/.test(t[i]);)i++}function l(){let p={};for(;i<n;){s();let g=t[i];if(!g||g===">"||g==="/"||g==="?")break;let y=i;for(;i<n&&!/[\s=/>?]/.test(t[i]);)i++;let F=t.slice(y,i);if(!F)break;s();let I="";if(t[i]==="="){i++,s();let x=t[i];if(x==='"'||x==="'"){i++;let m=i;for(;i<n&&t[i]!==x;)i++;I=Vt(t.slice(m,i)),t[i]===x&&i++}else{let m=i;for(;i<n&&!/[\s/>]/.test(t[i]);)i++;I=Vt(t.slice(m,i))}}p[F]=I}return p}for(;i<n;){let p=t.indexOf("<",i);if(p===-1){if(r.length>0){let m=Vt(t.slice(i));m.trim()&&(r[r.length-1].text+=m)}break}if(p>i&&r.length>0){let m=t.slice(i,p);m.length>0&&(r[r.length-1].text+=Vt(m))}if(i=p,t.startsWith("<?",i)){let m=t.indexOf("?>",i+2);if(m===-1)throw new Error("Unterminated XML processing instruction");i=m+2;continue}if(t.startsWith("<!--",i)){let m=t.indexOf("-->",i+4);if(m===-1)throw new Error("Unterminated XML comment");i=m+3;continue}if(t.startsWith("<![CDATA[",i)){let m=t.indexOf("]]>",i+9);if(m===-1)throw new Error("Unterminated XML CDATA section");r.length>0&&(r[r.length-1].text+=t.slice(i+9,m)),i=m+3;continue}if(t.startsWith("<!",i)){let m=0;for(i+=2;i<n;){let c=t[i];if(c==="[")m++;else if(c==="]")m=Math.max(0,m-1);else if(c===">"&&m===0){i++;break}i++}continue}if(t.startsWith("</",i)){i+=2;let m=t.indexOf(">",i);if(m===-1)throw new Error("Unterminated XML closing tag");let c=t.slice(i,m).trim();i=m+1;let T=r.pop();if(!T)throw new Error(`Unexpected closing tag </${c}>`);if(T.tag!==c)throw new Error(`Mismatched XML closing tag: expected </${T.tag}>, got </${c}>`);T.children.length>0&&!T.text.trim()&&(T.text="");continue}i++;let g=i;for(;i<n&&!/[\s/>]/.test(t[i]);)i++;let y=t.slice(g,i);if(!y)throw new Error(`Invalid XML tag at offset ${i}`);let F=l();s();let I=!1;if(t[i]==="/"&&(I=!0,i++),t[i]!==">")throw new Error(`Expected '>' in XML tag <${y}> at offset ${i}`);i++;let x={tag:y,attrs:F,children:[],text:""};r.length>0?r[r.length-1].children.push(x):o||(o=x),I||r.push(x)}if(r.length>0)throw new Error(`Unclosed XML tag <${r[r.length-1].tag}>`);if(!o)throw new Error("Empty XML document");return o}function C(e,t={},n){let i={};for(let[r,o]of Object.entries(t))o!==void 0&&(i[r]=String(o));return typeof n=="string"?{tag:e,attrs:i,children:[],text:n}:{tag:e,attrs:i,children:n??[],text:""}}function Z(e,t){return e?.children.find(n=>n.tag===t)}function me(e,t){return e?e.children.filter(n=>n.tag===t):[]}function V(e,t){let n=Z(e,t);return n?n.text.trim():void 0}function Wt(e,t){let n=t?.indent??"  ",i=[];t?.declaration!==!1&&i.push('<?xml version="1.0" encoding="UTF-8"?>'),t?.doctype&&i.push(`<!DOCTYPE ${t.doctype}>`);function r(o,s){let l=n.repeat(s),p=Object.entries(o.attrs).map(([g,y])=>` ${g}="${ur(y)}"`).join("");if(o.children.length===0&&o.text.length===0){i.push(`${l}<${o.tag}${p}/>`);return}if(o.children.length===0){i.push(`${l}<${o.tag}${p}>${ri(o.text)}</${o.tag}>`);return}i.push(`${l}<${o.tag}${p}>`),o.text.trim().length>0&&i.push(`${l}${n}${ri(o.text)}`);for(let g of o.children)r(g,s+1);i.push(`${l}</${o.tag}>`)}return r(e,0),`${i.join(`
`)}
`}function fr(e){if(!e)return"";if(!e.startsWith("file://"))return e;try{let t=new URL(e),n=decodeURIComponent(t.pathname);return/^\/[A-Za-z]:\//.test(n)&&(n=n.slice(1)),n}catch{return e.replace(/^file:\/\/localhost/,"").replace(/^file:\/\//,"")}}function pr(e,t){if(!e)return"file:///untitled.mp4";if(e.startsWith("file://")||/^https?:\/\//i.test(e))return e;let n=e.replace(/\\/g,"/");if(t&&!n.startsWith("/")&&!/^[A-Za-z]:/.test(n)){if(n.split("/").includes(".."))throw new Error("Relative media must stay inside the Final Cut bundle.");return n.split("/").filter(o=>o&&o!==".").map(encodeURIComponent).join("/")}return`file://${(n.startsWith("/")?n:`/${n}`).split("/").map(o=>encodeURIComponent(o)).join("/").replace(/%3A/gi,":")}`}function ai(e){let t=Z(e,"timeMap");if(!t)return 1;let n=me(t,"timept");if(n.length<2)return 1;let i=n[0],r=n[n.length-1],o=H(Te(i.attrs.time)),s=H(Te(r.attrs.time)),l=H(Te(i.attrs.value)),p=H(Te(r.attrs.value)),g=s-o,y=p-l;return g>0&&y>0?Math.round(y/g*1e4)/1e4:1}function si(e){let t=Z(e,"adjust-transform");if(!t)return;let n=(t.attrs.position??"0 0").trim().split(/\s+/).map(Number),i=(t.attrs.scale??"1 1").trim().split(/\s+/).map(Number),r=Number(t.attrs.rotation??"0");return{x:Number.isFinite(n[0])?n[0]:0,y:Number.isFinite(n[1])?n[1]:0,scaleX:Number.isFinite(i[0])?i[0]:1,scaleY:Number.isFinite(i[1])?i[1]:1,rotation:Number.isFinite(r)?r:0}}function oi(e){let t=Z(e,"adjust-volume");if(!t||!t.attrs.amount)return 0;let n=Number(t.attrs.amount.replace(/dB$/i,"").trim());return Number.isFinite(n)?n:0}function hn(e){let t=Z(e,"adjust-blend");if(!t||!t.attrs.amount)return 1;let n=Number(t.attrs.amount.trim());return Number.isFinite(n)?Math.max(0,Math.min(1,n)):1}function ci(e){let t=Z(e,"adjust-crop");if(!t)return;let n=Z(t,"trim-rect");if(!n)return;let i=o=>{let s=Number(o??"0");return!Number.isFinite(s)||s<=0?0:Math.round(Math.min(100,s)*100)/1e4},r={left:i(n.attrs.left),right:i(n.attrs.right),top:i(n.attrs.top),bottom:i(n.attrs.bottom)};return Le(r)?r:void 0}function li(e){let t=Z(e,"adjust-volume");if(!t)return;let n=Z(t,"fadeIn"),i=Z(t,"fadeOut"),r=n?.attrs.duration?Te(n.attrs.duration):void 0,o=i?.attrs.duration?Te(i.attrs.duration):void 0,s={...r&&H(r)>0?{fadeIn:r}:{},...o&&H(o)>0?{fadeOut:o}:{}};return Ke(s)?s:void 0}function di(e,t){let n={},i=re(30),r=g=>{let y=Te(g??"0s"),F=te(y,t);return J(F,i)<0?i:F},o=g=>(g??"").toLowerCase()==="smooth"?"ease":"linear",s=Z(e,"adjust-transform");if(s)for(let g of me(s,"param")){let y=(g.attrs.name??"").toLowerCase(),F=Z(g,"keyframeAnimation");if(F)for(let I of me(F,"keyframe")){let x=r(I.attrs.time),m=o(I.attrs.curve),c=(I.attrs.value??"").trim();if(y==="position"){let[T,h]=c.split(/\s+/),u=Number(T),v=Number(h);Number.isFinite(u)&&(n.positionX??=[]).push({offset:x,value:u,interpolation:m}),Number.isFinite(v)&&(n.positionY??=[]).push({offset:x,value:v,interpolation:m})}else if(y==="scale"){let[T,h]=c.split(/\s+/),u=Number(T),v=Number(h??T);Number.isFinite(u)&&(n.scaleX??=[]).push({offset:x,value:u,interpolation:m}),Number.isFinite(v)&&(n.scaleY??=[]).push({offset:x,value:v,interpolation:m})}else if(y==="rotation"){let T=Number(c);Number.isFinite(T)&&(n.rotation??=[]).push({offset:x,value:T,interpolation:m})}}}let l=Z(e,"adjust-blend");if(l)for(let g of me(l,"param")){if((g.attrs.name??"").toLowerCase()!=="opacity")continue;let y=Z(g,"keyframeAnimation");if(y)for(let F of me(y,"keyframe")){let I=Number((F.attrs.value??"").trim());Number.isFinite(I)&&(n.opacity??=[]).push({offset:r(F.attrs.time),value:Math.max(0,Math.min(1,I)),interpolation:o(F.attrs.curve)})}}let p=Z(e,"adjust-volume");if(p)for(let g of me(p,"param")){if((g.attrs.name??"").toLowerCase()!=="volume")continue;let y=Z(g,"keyframeAnimation");if(y)for(let F of me(y,"keyframe")){let I=Number((F.attrs.value??"").replace(/dB$/i,"").trim());Number.isFinite(I)&&(n.volumeDb??=[]).push({offset:r(F.attrs.time),value:I,interpolation:o(F.attrs.curve)})}}return ct(n)?n:void 0}function gr(e){let t=Z(e,"metadata");if(t)for(let n of me(t,"md")){let i=(n.attrs.key??"").toLowerCase();if(i==="com.apple.proapps.studio.reel"||i==="reel"||i.endsWith(".reel")){let r=(n.attrs.value??"").trim();if(r)return r}}}function hr(e,t){let n=`${e??""} ${t??""}`.toLowerCase();return n.includes("[cutbridge]")||n.includes("downgraded")||n.includes("yellow")?"yellow":n.includes("missing")||n.includes("error")||n.includes("red")?"red":n.includes("green")||n.includes("approved")?"green":n.includes("purple")?"purple":n.includes("cyan")?"cyan":n.includes("orange")?"orange":n.includes("pink")?"pink":"blue"}function br(e){let t=Z(e,"text");if(t){let n=me(t,"text-style");if(n.length>0)return n.map(i=>i.text).join("").trim();if(t.text.trim())return t.text.trim()}return e.attrs.name?.trim()??""}function mi(e,t){let n=It(e);if(n.tag!=="fcpxml")throw new Error(`Expected <fcpxml> root element, got <${n.tag}>`);let i=Z(n,"resources"),r=new Map,o=[],s=new Map;for(let a of me(i,"format")){let k=a.attrs.id??"r1",D=a.attrs.frameDuration?Ln(a.attrs.frameDuration):{num:30,den:1,dropFrame:!1},B=Number(a.attrs.width)||1920,N=Number(a.attrs.height)||1080;r.set(k,{fps:D,width:B,height:N,colorSpace:a.attrs.colorSpace})}for(let a of me(i,"asset")){let k=a.attrs.id??`r${o.length+2}`,B=Z(a,"media-rep")?.attrs.src??a.attrs.src??"",N=fr(B),z=a.attrs.hasVideo==="1"||a.attrs.hasVideo==="true",X=a.attrs.hasAudio==="1"||a.attrs.hasAudio==="true",S=/\.(png|jpe?g|webp|tiff?|heic|avif|bmp)(?:[?#]|$)/i.test(N)?"image":!z&&(X||/\.(mp3|wav|m4a|aac|flac|ogg)$/i.test(N))?"audio":"video",f=a.attrs.duration?Te(a.attrs.duration):{value:10,rate:1},M=a.attrs.format?r.get(a.attrs.format):void 0,j=a.attrs.name||(N?Ue(N):k),W=gr(a)??Fe(N||j,o.length+1),Y={id:k,name:j,path:N,reelName:W,mediaType:S,duration:f,width:M?.width,height:M?.height,fps:M?.fps,colorSpace:a.attrs.colorSpaceOverride||M?.colorSpace,sampleRate:Number(a.attrs.audioRate)>0?Number(a.attrs.audioRate):void 0,hasVideo:z||S==="video"||S==="image",hasAudio:X||S==="audio"};o.push(Y),s.set(k,Y)}let l=Z(n,"library"),p=Z(l,"event")??Z(n,"event"),g=Z(p,"project")??Z(n,"project"),y=Z(g,"sequence")??Z(n,"sequence");if(!y)throw new Error("FCPXML document does not contain a <sequence> element");let F=(y.attrs.format?r.get(y.attrs.format):void 0)??r.values().next().value??{fps:{num:30,den:1,dropFrame:!1},width:1920,height:1080},I=Te(y.attrs.tcStart??"0s");y.attrs.tcFormat&&(F.fps={...F.fps,dropFrame:y.attrs.tcFormat==="DF"});let x=Z(y,"spine");if(!x)throw new Error("FCPXML <sequence> does not contain a <spine> element");let m=[];(y.attrs.audioLayout&&y.attrs.audioLayout!=="stereo"||y.attrs.audioRate&&!["48k","48000"].includes(y.attrs.audioRate))&&m.push({category:"audio",feature:"Sequence audio layout",message:`FCPXML ${y.attrs.audioLayout??""} ${y.attrs.audioRate??""} is projected to 48 kHz stereo.`});for(let a of me(i,"asset"))Number(a.attrs.audioChannels)>2&&m.push({category:"audio",feature:"Multichannel source",message:`${a.attrs.id}: ${a.attrs.audioChannels} channels have no routing in the flat timeline.`});H(I)&&m.push({category:"cuts",feature:"Sequence timecode",message:`FCPXML sequence start ${y.attrs.tcStart} is normalized to zero.`});function c(a,k){let D=a.attrs.name||a.attrs.ref||k;if(["ref-clip","mc-clip","sync-clip","audition"].includes(a.tag)&&m.push({category:"cuts",feature:"Unsupported compound clip",severity:"red",message:`${a.tag} ${D} (${a.attrs.duration??"unknown duration"}) cannot be expanded. Render or flatten it first.`}),a.tag==="timeMap"){let B=me(a,"timept");(B.length!==2||B.some(N=>N.attrs.interp&&N.attrs.interp!=="linear")||H(Te(B[1]?.attrs.value))<=H(Te(B[0]?.attrs.value)))&&m.push({category:"speed",feature:"Nonlinear or non-forward timeMap",message:`${k}: ${B.length} time points reduced to one forward rate.`})}["filter-video","filter-audio","filter-video-mask"].includes(a.tag)&&m.push({category:"effects",feature:"FCPXML filter omitted",message:`${k}: ${a.tag} ${D}.`}),a.tag==="keyframe"&&(a.attrs.curve&&!["linear","smooth"].includes(a.attrs.curve)||a.attrs.interp||a.attrs.inTime||a.attrs.outTime)&&m.push({category:"keyframes",feature:"FCPXML interpolation simplified",message:`${k} at ${a.attrs.time}: curve controls are not represented.`}),a.tag==="param"&&Z(a,"keyframeAnimation")&&!["position","scale","rotation","volume","opacity"].includes((a.attrs.name??"").toLowerCase())&&m.push({category:"keyframes",feature:"FCPXML animation omitted",message:`${k}: ${D}.`});for(let B of a.children)c(B,D)}let T=new Map,h=[],u=0;function v(a,k,D,B){let N=T.get(a);return N||(N={kind:k,laneNum:D,name:B,clips:[]},T.set(a,N)),N.clips}function _(a,k,D){for(let B of a.children)if(B.tag==="marker"||B.tag==="chapter-marker"){let N=Te(B.attrs.start??"0s"),z=B.attrs.duration?Te(B.attrs.duration):void 0,X=le(k,te(N,D)),S=J(X,re(F.fps.num))<0?re(F.fps.num):X,f=B.attrs.value??`Marker ${h.length+1}`,M=B.attrs.note??"";h.push({id:`m-${h.length+1}`,name:f,note:M,time:S,...z?{duration:z}:{},color:hr(f,M),origin:f.startsWith("[CutBridge]")?"cutbridge-downgrade":"user"})}}function L(a,k,D){_(a,k,D);for(let B of a.children){if(B.tag!=="asset-clip"&&B.tag!=="clip"&&B.tag!=="video"&&B.tag!=="audio"&&B.tag!=="title")continue;let N=Number(B.attrs.lane??"0"),z=Te(B.attrs.offset??"0s"),X=Te(B.attrs.start??"0s"),S=Te(B.attrs.duration??"0s");if(J(S,re(F.fps.num))<=0)continue;let f=te(z,D),M=le(k,f),j=le(M,S);if(u++,B.tag==="title"){let Ce=br(B);if(!Ce)continue;let Ee=new Map(me(Z(B,"metadata"),"md").map(Xe=>[Xe.attrs.key,Xe.attrs.value])),we=Ee.get("io.github.xixihhhh.dialogueId"),Oe=Number(Ee.get("io.github.xixihhhh.semanticRevision")??1),Me=`subtitle:${N}`;v(Me,"subtitle",N,N>=3?`T${N-2} Subtitles`:"T1 Subtitles").push({id:`sub-${u}`,name:Ce.split(`
`)[0].slice(0,40),sourceIn:re(F.fps.num),sourceOut:S,timelineIn:M,timelineOut:j,speed:1,volumeDb:0,opacity:hn(B),enabled:B.attrs.enabled!=="0",text:Ce,...we?{metadata:{dialogue:{dialogueId:we,speaker:Ee.get("io.github.xixihhhh.speaker")||"narrator",semanticRevision:Number.isSafeInteger(Oe)&&Oe>0?Oe:1}}}:{}});continue}let W=B.attrs.ref,Y=W?s.get(W):void 0,K=ai(B),q=K!==1?Be(S,K):S,ee=(B.attrs.audioRole??B.attrs.role??"").toLowerCase(),ne=B.tag==="audio"||N<0||Y?.mediaType==="audio"||ee.includes("dialogue")||ee.includes("music")||ee.includes("effects"),ae,se;ne?ee.includes("music")||/bgm|music/i.test(B.attrs.name??Y?.name??"")?(ae="bgm",se=`A${Math.abs(N)||1} BGM`):ee.includes("dialogue")||/voice|vo|narration/i.test(B.attrs.name??Y?.name??"")?(ae="voiceover",se=`A${Math.abs(N)||1} Voiceover`):(ae="audio",se=`A${Math.abs(N)||1} Audio`):(ae="overlay",se=`V${N+1} Overlay`);let de=`${ne?"audio":"overlay"}:${N}`,ge=v(de,ae,N,se),be=ci(B),ie=di(B,X),$e=li(B);ge.push({id:`c-${u}`,name:B.attrs.name||Y?.name||`Clip ${u}`,assetId:Y?.id,sourcePath:Y?.path,reelName:Y?.reelName??Fe(Y?.path||B.attrs.name||`c-${u}`),sourceIn:X,sourceOut:le(X,q),timelineIn:M,timelineOut:j,speed:K,volumeDb:oi(B),opacity:hn(B),enabled:B.attrs.enabled!=="0",transform:si(B),...be?{crop:be}:{},...ie?{keyframes:ie}:{},...$e?{audioFade:$e}:{}}),L(B,M,X)}}let d=v("video:0","video",0,"V1 Main"),w=re(F.fps.num),b,O=new Map(me(i,"media").map(a=>[a.attrs.id,Z(a,"sequence")]));function $(a,k,D){if(!a.attrs.ref)return!1;let B=O.get(a.attrs.ref),N=Z(B,"spine");if(!B||!N?.children.length||D.value<=0||a.children.length||N.children.some(M=>!["asset-clip","gap"].includes(M.tag)||M.children.length||!M.attrs.duration||Number(M.attrs.lane??0)!==0||M.tag==="asset-clip"&&!s.get(M.attrs.ref??"")?.hasVideo))return!1;let z=Te(B.attrs.tcStart),X=a.attrs.start?Te(a.attrs.start):z,S=le(X,D),f=[];for(let M of N.children){let j=M.attrs.offset?Te(M.attrs.offset):z,W=Te(M.attrs.duration);if(W.value<=0||J(j,z)<0)return!1;z=le(j,W);let Y=We(j,X),K=ot(z,S);J(Y,K)>=0||f.push({...M,attrs:{...M.attrs,offset:ye(le(I,le(k,te(Y,X)))),start:ye(le(Te(M.attrs.start),te(Y,j))),duration:ye(te(K,Y)),enabled:a.attrs.enabled==="0"?"0":M.attrs.enabled??"1"}})}if(!f.length)return!1;m.push({category:"tracks",feature:"Compound clip flattened",message:`${a.attrs.name||a.attrs.ref}: edits were cropped to the parent window. The compound grouping is lost.`});for(let M of f)R(M);return!0}function R(a){if(a.tag==="transition"){c(a,"spine");let X=Te(a.attrs.duration??"1/2s"),S={type:a.attrs.name||"Cross Dissolve",duration:X},f=d.at(-1);if(a.attrs.offset){let M=te(Te(a.attrs.offset),I),j=te(w,M);j.value>=0&&J(j,X)<=0&&(S.inOffset=j,S.outOffset=te(X,j))}f&&J(f.timelineOut,w)===0&&(f.transitionOut=S),b=S;return}let k=Te(a.attrs.duration??"0s"),D=Te(a.attrs.start??"0s"),B=a.attrs.offset?te(Te(a.attrs.offset),I):w,N=J(B,re(F.fps.num))<0?w:B,z=le(N,k);if(a.tag==="ref-clip"&&$(a,N,k)){w=z;return}if(c(a,"spine"),a.tag==="gap"){L(a,N,D),b=void 0,w=z;return}if(a.tag==="asset-clip"||a.tag==="clip"||a.tag==="video"){u++;let X=a.attrs.ref,S=X?s.get(X):void 0,f=ai(a),M=f!==1?Be(k,f):k,j=ci(a),W=di(a,D),Y=li(a);d.push({id:`c-${u}`,name:a.attrs.name||S?.name||`Clip ${u}`,assetId:S?.id,sourcePath:S?.path,reelName:S?.reelName??Fe(S?.path||a.attrs.name||`c-${u}`),sourceIn:D,sourceOut:le(D,M),timelineIn:N,timelineOut:z,speed:f,volumeDb:oi(a),opacity:hn(a),enabled:a.attrs.enabled!=="0",transform:si(a),...j?{crop:j}:{},...W?{keyframes:W}:{},...Y?{audioFade:Y}:{},...b?{transitionIn:b}:{}}),b=void 0,L(a,N,D),w=z}else k.value>0&&(b=void 0,w=z)}for(let a of x.children)R(a);let U=[],P=Array.from(T.values()).sort((a,k)=>{let D=N=>N==="video"?0:N==="overlay"?1:N==="voiceover"||N==="audio"?2:N==="bgm"?3:4,B=D(a.kind)-D(k.kind);return B!==0?B:Math.abs(a.laneNum)-Math.abs(k.laneNum)}),E=0,G=0,A=0;for(let a of P){if(a.clips.length===0&&a.kind!=="video")continue;let k=a.kind==="video"||a.kind==="overlay"?E++:a.kind==="subtitle"?A++:G++;U.push({id:`${a.kind==="voiceover"?"vo":a.kind[0]}${k+1}`,name:a.name,kind:a.kind,index:k,clips:a.clips})}return Ge(U.slice(0,1),w),Ge(U,Te(y.attrs.duration)),{schemaVersion:"1.0",id:g?.attrs.uid??`fcpxml-${Date.now()}`,name:t?.name||g?.attrs.name||p?.attrs.name||"FCPXML Timeline",sourceFormat:"fcpxml",metadata:{fcpxmlVersion:n.attrs.version},importWarnings:m,fps:F.fps,startTimecode:oe(I,F.fps),width:F.width,height:F.height,audioSampleRate:48e3,assets:o,tracks:U,markers:h}}function ui(e,t){let n=e.fps,i=Ae(Pe(e),n),r=[];r.push(C("format",{id:"r1",name:`FFVideoFormat${e.height}p${Math.round(n.num/n.den*100)/100}`,frameDuration:Un(n),width:e.width,height:e.height,colorSpace:"1-1-1 (Rec. 709)"}));let o=new Map,s=2;function l(b,O){let $=b.assetId||b.sourcePath||b.name,R=o.get($);if(R)return R;let U=e.assets.find(D=>D.id===b.assetId),P=`r${s++}`;o.set($,P);let E=b.sourcePath||U?.path||`/${b.name.replace(/\s+/g,"_")}.${O?"wav":"mp4"}`,G=O||U?.mediaType==="audio",A=U?Ae(U.duration,n):Ae(b.sourceOut,n),a=J(A,b.sourceOut)<0?Ae(b.sourceOut,n):A,k=b.reelName||U?.reelName||Fe(E||b.name,s);return r.push(C("asset",{id:P,name:U?.name||b.name,start:"0s",duration:ye(J(a,re(n.num))>0?a:ce(30,n),n),hasVideo:G?void 0:"1",hasAudio:U?.mediaType==="image"?void 0:"1",format:G?void 0:"r1",audioSources:"1",audioChannels:"2",audioRate:String(e.audioSampleRate??48e3)},[C("media-rep",{kind:"original-media",src:pr(E,t?.bundle)}),C("metadata",{},[C("md",{key:"com.apple.proapps.studio.reel",value:k})])])),P}let p=e.tracks.some(b=>b.kind==="subtitle"&&b.clips.length>0),g=`r${s++}`;p&&r.push(C("effect",{id:g,name:"Basic Title",uid:".../Titles.localized/Bumper:Opener.localized/Basic Title.localized/Basic Title.moti"}));function y(b){let O=[],$=Ae(b.sourceIn,n),R=b.keyframes;if(b.speed&&Math.abs(b.speed-1)>.001){let A=ut(b),a=zn(b),k=J(a,re(n.num))>0?a:Be(A,b.speed);O.push(C("timeMap",{},[C("timept",{time:"0s",value:"0s",interp:"smooth2"}),C("timept",{time:ye(A,n),value:ye(k,n),interp:"smooth2"})]))}Le(b.crop)&&b.crop&&O.push(C("adjust-crop",{mode:"trim"},[C("trim-rect",{left:String(Math.round(b.crop.left*1e4)/100),right:String(Math.round(b.crop.right*1e4)/100),top:String(Math.round(b.crop.top*1e4)/100),bottom:String(Math.round(b.crop.bottom*1e4)/100)})]));let U=!!(R?.positionX?.length||R?.positionY?.length||R?.scaleX?.length||R?.scaleY?.length||R?.rotation?.length);if(Tt(b.transform)&&b.transform||U){let A=b.transform??{x:0,y:0,scaleX:1,scaleY:1,rotation:0},a=[];if(R?.positionX?.length||R?.positionY?.length){let k=At(R.positionX??[],R.positionY??[],A.x,A.y).map(D=>C("keyframe",{time:ye(le($,D.offset),n),value:`${D.x} ${D.y}`,curve:D.interpolation==="ease"?"smooth":"linear"}));a.push(C("param",{name:"position"},[C("keyframeAnimation",{},k)]))}if(R?.scaleX?.length||R?.scaleY?.length){let k=At(R.scaleX??[],R.scaleY??[],A.scaleX,A.scaleY).map(D=>C("keyframe",{time:ye(le($,D.offset),n),value:`${D.x} ${D.y}`,curve:D.interpolation==="ease"?"smooth":"linear"}));a.push(C("param",{name:"scale"},[C("keyframeAnimation",{},k)]))}R?.rotation?.length&&a.push(C("param",{name:"rotation"},[C("keyframeAnimation",{},R.rotation.map(k=>C("keyframe",{time:ye(le($,k.offset),n),value:String(k.value),curve:k.interpolation==="ease"?"smooth":"linear"})))])),O.push(C("adjust-transform",{position:`${A.x} ${A.y}`,scale:`${A.scaleX} ${A.scaleY}`,rotation:`${A.rotation}`},a))}let P=!!R?.opacity?.length;if(b.opacity<.999||P){let A=P?[C("param",{name:"opacity"},[C("keyframeAnimation",{},R.opacity.map(a=>C("keyframe",{time:ye(le($,a.offset),n),value:String(Math.round(a.value*1e3)/1e3),curve:a.interpolation==="ease"?"smooth":"linear"})))])]:[];O.push(C("adjust-blend",{amount:String(Math.round(b.opacity*1e3)/1e3)},A))}let E=!!R?.volumeDb?.length,G=Ke(b.audioFade);if(Math.abs(b.volumeDb)>.01||E||G){let A=[];b.audioFade?.fadeIn&&H(b.audioFade.fadeIn)>0&&A.push(C("fadeIn",{type:"easeIn",duration:ye(b.audioFade.fadeIn,n)})),b.audioFade?.fadeOut&&H(b.audioFade.fadeOut)>0&&A.push(C("fadeOut",{type:"easeOut",duration:ye(b.audioFade.fadeOut,n)})),E&&A.push(C("param",{name:"volume"},[C("keyframeAnimation",{},R.volumeDb.map(a=>C("keyframe",{time:ye(le($,a.offset),n),value:`${a.value}dB`,curve:a.interpolation==="ease"?"smooth":"linear"})))])),O.push(C("adjust-volume",{amount:`${b.volumeDb}dB`},A))}return O}let F=[],I=1;for(let b of e.tracks)if(b.kind==="overlay"||b.kind==="video"&&b.index>0){let O=I++;for(let $ of b.clips){let R=l($,!1),U=Ae($.timelineIn,n),P=Ae(ut($),n),E=Ae($.sourceIn,n);F.push(C("asset-clip",{name:$.name,ref:R,lane:O,offset:ye(U,n),start:ye(E,n),duration:ye(P,n),enabled:$.enabled?void 0:"0",format:"r1"},y($)))}}let x=-1;for(let b of e.tracks)if(b.kind==="audio"||b.kind==="voiceover"||b.kind==="bgm"){let O=x--,$=b.kind==="bgm"?"music":(b.kind==="voiceover","dialogue");for(let R of b.clips){let U=l(R,!0),P=Ae(R.timelineIn,n),E=Ae(ut(R),n),G=Ae(R.sourceIn,n);F.push(C("asset-clip",{name:R.name,ref:U,lane:O,offset:ye(P,n),start:ye(G,n),duration:ye(E,n),audioRole:$,enabled:R.enabled?void 0:"0"},y(R)))}}let m=Math.max(I,3),c=1;for(let b of e.tracks)if(b.kind==="subtitle"){let O=m++;for(let $ of b.clips){let R=($.text??"").trim();if(!R)continue;let U=Ae($.timelineIn,n),P=Ae(ut($),n),E=Xt($),G=`ts${c++}`;F.push(C("title",{name:R.split(`
`)[0].slice(0,40),ref:g,lane:O,offset:ye(U,n),start:"0s",duration:ye(P,n)},[C("text",{},[C("text-style",{ref:G},R)]),C("text-style-def",{id:G},[C("text-style",{font:"Helvetica",fontSize:$.textStyle?.fontSize?String(Math.round($.textStyle.fontSize*6)):"48",fontFace:"Bold",fontColor:"1 1 1 1",alignment:"center"})]),...E?[C("metadata",{},Object.entries(E).map(([A,a])=>C("md",{key:"io.github.xixihhhh."+A,value:String(a)})))]:[]]))}}let T=e.markers.map(b=>C("marker",{start:ye(Ae(b.time,n),n),duration:ye(b.duration?Ae(b.duration,n):ce(1,n),n),value:b.name,note:b.note||void 0})),h=e.tracks.find(b=>b.kind==="video"&&b.index===0)??e.tracks.find(b=>b.kind==="video"),u=[],v=re(n.num),_=null,L=re(n.num),d=re(n.num);if(h&&h.clips.length>0){let b=[...h.clips].sort((O,$)=>J(O.timelineIn,$.timelineIn));for(let O of b){let $=Ae(O.timelineIn,n),R=Ae(O.timelineOut,n),U=te(R,$);if(J(U,re(n.num))<=0)continue;if(J($,v)>0){let A=te($,v),a=C("gap",{name:"Gap",offset:ye(v,n),start:"0s",duration:ye(A,n)});u.push(a),_||(_=a,L=re(n.num),d=v)}let P=l(O,!1),E=Ae(O.sourceIn,n),G=C("asset-clip",{name:O.name,ref:P,offset:ye($,n),start:ye(E,n),duration:ye(U,n),enabled:O.enabled?void 0:"0",format:"r1",tcFormat:n.dropFrame?"DF":"NDF"},y(O));if(u.push(G),_||(_=G,L=E,d=$),O.transitionOut&&J(O.transitionOut.duration,re(n.num))>0){let A=Ae(O.transitionOut.duration,n),a=J(A,re(n.num))>0?A:ce(1,n),k=O===b.at(-1)&&!h.trailingGap?.value,D=O.transitionOut.inOffset??(k?a:Be(a,.5)),B=te(R,Ae(D,n)),N=J(B,re(n.num))>=0?B:re(n.num);u.push(C("transition",{name:O.transitionOut.type||"Cross Dissolve",offset:ye(N,n),duration:ye(a,n)}))}v=R}h.trailingGap?.value&&u.push(C("gap",{name:"Gap",offset:ye(v,n),start:"0s",duration:ye(h.trailingGap,n)}))}else{let b=C("gap",{name:"Gap",offset:"0s",start:"0s",duration:ye(i,n)});u.push(b),_=b,L=re(n.num),d=re(n.num)}if(_){let b=te(L,d);for(let O of F){let $=Te(O.attrs.offset??"0s");O.attrs.offset=ye(le($,b),n),_.children.push(O)}for(let O of T){let $=Te(O.attrs.start??"0s");O.attrs.start=ye(le($,b),n),_.children.push(O)}}let w=C("fcpxml",{version:"1.10"},[C("resources",{},r),C("library",{},[C("event",{name:e.name},[C("project",{name:e.name},[C("sequence",{format:"r1",duration:ye(i,n),tcStart:"0s",tcFormat:n.dropFrame?"DF":"NDF",audioLayout:"stereo",audioRate:`${Math.round((e.audioSampleRate??48e3)/1e3)}k`},[C("spine",{},u)])])])])]);return Wt(w,{declaration:!0,doctype:"fcpxml"})}function Ct(e){return Array.isArray(e)?e.map(xe).filter(t=>t!==null):[]}function Dt(e){return String(e.id??e.track_id??"")}function Nt(e){return pi(e.kind??e.track_kind??e.type??e.track_type??e.media_kind)}function fi(e,t,n){if(typeof e!="string"||!e||e==="cut")return;let i=xe(t);return i?.type===e&&xe(i.duration)?i:{type:e,duration:Re(typeof n=="number"?n:.5)}}function xe(e){return e&&typeof e=="object"&&!Array.isArray(e)?e:null}function pi(e){let t=typeof e=="string"?e.trim().toLowerCase():"video";if(["video","visual","image","photo","still"].includes(t))return{kind:"video"};if(t==="audio")return{kind:"audio"};if(["voiceover","bgm","music","sfx","dialogue","narration"].includes(t))return{kind:"audio",role:t};if(["subtitle","subtitles","caption","captions","text"].includes(t))return{kind:"subtitle"};if(["overlay","overlays","graphics","sticker"].includes(t))return{kind:"overlay"};throw new Error("Unknown manifest track kind: "+t)}function gi(e,t){let n=typeof e=="string"?xe(JSON.parse(e)):e;if(!n)throw new Error("shot-manifest.json must be a JSON object");let i=String(n.schema_version??"");if(i!=="1.0")throw new Error(`Unsupported shot-manifest schema_version "${i}"; expected "1.0"`);let r=typeof n.fps=="number"&&Number.isFinite(n.fps)&&n.fps>0?n.fps:30,o=xe(n.dialogues),s=xe(o?.fps),l=mt(r,typeof s?.dropFrame=="boolean"?s.dropFrame:void 0),p=typeof n.aspect_ratio=="string"&&n.aspect_ratio.trim()?n.aspect_ratio.trim():"16:9",g=Hn(p),y=xe(n.metadata)??{},F=xe(y.cutbridge),I=typeof F?.width=="number"?F.width:g.width,x=typeof F?.height=="number"?F.height:g.height,m=[],c=new Map,T=[];function h(S,f,M,j){if(!S)return;let W=`${f}:${S}`,Y=c.get(W);if(Y){let q=Re(M);return J(q,Y.duration)>0&&(Y.duration=q),Y}let K={id:`asset-${m.length+1}`,name:j||Ue(S)||`Asset ${m.length+1}`,path:S,mediaType:f,duration:Re(Math.max(1,M)),...f!=="audio"?{width:I,height:x}:{},hasVideo:f!=="audio",hasAudio:f!=="image"};return m.push(K),c.set(W,K),K}let u=Ct(n.tracks),v=new Map(u.map(S=>[Dt(S),S]));if(v.size!==u.length)throw new Error("Duplicate manifest track ID.");let _=new Set,L=[],d=u.find(S=>Nt(S).kind==="video"),w=u.find(S=>Nt(S).kind==="subtitle"),b=Ct(n.shots),O=[],$=[],R=xe(F?.shotExtras)??{};for(let S=0;S<b.length;S++){let f=xe(b[S]);if(!f)continue;let M=f.track_id??f.trackId??f.track,j=v.get(String(M??""));if(M&&u.length&&!j)throw new Error("Unknown shot track reference: "+M);let W=[f.kind,f.track_kind,f.type,f.track_type,f.media_kind];if(j&&Nt(j).kind!=="video"||W.some(Oe=>pi(Oe).kind!=="video")){L.push({category:"tracks",feature:"Non visual shot",message:"Skipped a non-visual row in shots.",clipId:String(f.id??S)});continue}let Y=W.some(Oe=>Oe==="image"||Oe==="photo"||Oe==="still"),K=typeof f.id=="string"&&f.id.trim()?f.id.trim():`shot-${String(S+1).padStart(3,"0")}`;if(_.has(K))throw new Error("Duplicate shot ID: "+K);_.add(K);let q=typeof f.title=="string"&&f.title.trim()?f.title.trim():K,ee=typeof f.source_uri=="string"?f.source_uri.trim():"",ne=Number(f.source_in_s??0),ae=Number(f.source_out_s??0),se=Number(f.timeline_in_s??0),de=Number(f.timeline_out_s??0);if(se<0||ne<0)throw new Error("Negative shot time: "+K);if(!Number.isFinite(se)||!Number.isFinite(de)||de<=se)continue;let ge=typeof f.speed=="number"&&f.speed>0?f.speed:1,be=h(ee,Y?"image":"video",Math.max(ae,de),q),ie=xe(R[K]),$e=fi(f.transition_in,ie?.transitionIn,f.transition_in_duration_s),Ce=fi(f.transition_out,ie?.transitionOut,f.transition_out_duration_s),{subtitles:Ee,...we}=f;if(O.push({id:K,name:q,assetId:be?.id,sourcePath:ee||void 0,sourceIn:Re(Math.max(0,ne)),sourceOut:Re(Math.max(ne,ae)),timelineIn:Re(se),timelineOut:Re(de),speed:ge,volumeDb:typeof ie?.volumeDb=="number"?ie.volumeDb:0,opacity:typeof ie?.opacity=="number"?ie.opacity:1,enabled:ie?.enabled!==!1,...typeof ie?.reelName=="string"?{reelName:ie.reelName}:{},...xe(ie?.transform)?{transform:ie.transform}:{},...xe(ie?.crop)?{crop:ie.crop}:{},...xe(ie?.keyframes)?{keyframes:ie.keyframes}:{},...xe(ie?.audioFade)?{audioFade:ie.audioFade}:{},...Array.isArray(ie?.effects)?{effects:ie.effects}:{},...Array.isArray(ie?.speedPoints)?{speedPoints:ie.speedPoints}:{},...Array.isArray(ie?.markers)?{markers:ie.markers}:{},...$e?{transitionIn:$e}:{},...Ce?{transitionOut:Ce}:{},metadata:{manifestShot:we,...Y?{media_kind:"image"}:{},...typeof f.prompt=="string"?{prompt:f.prompt}:{},...typeof f.hook=="string"?{hook:f.hook}:{},...typeof f.score=="number"?{score:f.score}:{}}}),Array.isArray(f.subtitles))for(let Oe of f.subtitles){let Me=xe(Oe);if(!Me)continue;let He=typeof Me.text=="string"?Me.text.trim():"",Xe=Number(Me.start_s??Me.start??se),at=Number(Me.end_s??Me.end??de);if(!He||!Number.isFinite(Xe)||!Number.isFinite(at)||at<=Xe)continue;let Ft=Re(Xe),Ot=Re(at);$.push({id:`sub-${$.length+1}`,name:He.split(`
`)[0].slice(0,40),sourceIn:re(l.num),sourceOut:te(Ot,Ft),timelineIn:Ft,timelineOut:Ot,speed:1,volumeDb:0,opacity:1,enabled:!0,text:He,metadata:{shotId:K,manifestSubtitle:{...Me,...Me.dialogue_id===void 0&&f.subtitles.length===1&&typeof f.dialogue_id=="string"?{dialogue_id:f.dialogue_id}:{}}},textStyle:{...typeof Me.speaker=="string"?{speaker:Me.speaker}:{},...typeof Me.language=="string"?{language:Me.language}:{}}})}}T.push({id:d&&Dt(d)||"v1",name:typeof d?.name=="string"?d.name:"V1 Main",muted:!!d?.muted,kind:"video",index:0,clips:O});let U=new Set;if(Array.isArray(F?.extraTracks))for(let S of F.extraTracks){let f=xe(S);if(!f||!Array.isArray(f.clips))continue;let M=typeof f.id=="string"?f.id:`extra-${T.length+1}`;U.add(M);let j=typeof f.kind=="string"?f.kind:"audio",W=[];for(let Y of f.clips){let K=xe(Y);if(!K)continue;let q=typeof K.sourcePath=="string"?K.sourcePath:void 0,ee=Re(Number(K.sourceInSec??0)),ne=Re(Number(K.sourceOutSec??0)),ae=Re(Number(K.timelineInSec??0)),se=Re(Number(K.timelineOutSec??0)),de=j==="audio"||j==="voiceover"||j==="bgm"?"audio":K.mediaType==="image"?"image":"video",ge=q?h(q,de,Math.max(Number(K.sourceOutSec??1),1),String(K.name??"")):void 0;W.push({id:typeof K.id=="string"?K.id:`c-${W.length+1}`,name:typeof K.name=="string"?K.name:`Clip ${W.length+1}`,assetId:ge?.id,sourcePath:q,sourceIn:ee,sourceOut:ne,timelineIn:ae,timelineOut:se,speed:typeof K.speed=="number"&&K.speed>0?K.speed:1,volumeDb:typeof K.volumeDb=="number"?K.volumeDb:0,opacity:typeof K.opacity=="number"?K.opacity:1,enabled:K.enabled!==!1,...typeof K.reelName=="string"?{reelName:K.reelName}:{},...xe(K.transform)?{transform:K.transform}:{},...xe(K.crop)?{crop:K.crop}:{},...xe(K.keyframes)?{keyframes:K.keyframes}:{},...xe(K.audioFade)?{audioFade:K.audioFade}:{},...Array.isArray(K.effects)?{effects:K.effects}:{},...Array.isArray(K.markers)?{markers:K.markers}:{},...Array.isArray(K.speedPoints)?{speedPoints:K.speedPoints}:{},...xe(K.transitionIn)?{transitionIn:K.transitionIn}:{},...xe(K.transitionOut)?{transitionOut:K.transitionOut}:{},...xe(K.textStyle)?{textStyle:K.textStyle}:{},...typeof K.text=="string"?{text:K.text}:{}})}T.push({id:M,name:typeof f.name=="string"?f.name:M,kind:j,index:typeof f.index=="number"?f.index:T.length,muted:!!f.muted,locked:!!f.locked,...typeof f.volumeDb=="number"?{volumeDb:f.volumeDb}:{},clips:W})}let P=O.reduce((S,f)=>Math.max(S,H(f.timelineOut)),0),E=T.filter(S=>S.kind==="audio"||S.kind==="voiceover"||S.kind==="bgm").length;for(let S of u){let f=xe(S);if(!f)continue;let M=typeof f.id=="string"?f.id:typeof f.track_id=="string"?f.track_id:"";if(M&&U.has(M))continue;let{kind:j,role:W}=Nt(f),Y=typeof f.uri=="string"?f.uri.trim():"";if((j==="audio"||j==="overlay")&&Y&&P>0){let K=(typeof f.role=="string"?f.role:W??"").toLowerCase(),q=j==="overlay"?"overlay":K==="bgm"||K==="music"?"bgm":K==="voiceover"||K==="narration"?"voiceover":"audio",ee=h(Y,j==="overlay"?"video":"audio",P,typeof f.name=="string"?f.name:void 0),ne=typeof f.volume=="number"?nt(f.volume):0;T.push({id:M||`a${E+1}`,name:typeof f.name=="string"?f.name:q==="overlay"?"Overlay":q==="bgm"?"BGM":"Voiceover",kind:q,index:E++,muted:!!f.muted,clips:[{id:`${M||"audio"}-clip-1`,name:ee?.name??"Audio Track",assetId:ee?.id,sourcePath:Y,sourceIn:re(l.num),sourceOut:Re(P),timelineIn:re(l.num),timelineOut:Re(P),speed:1,volumeDb:ne,opacity:1,enabled:!f.muted}]})}}let G=S=>JSON.stringify([H(S.timelineIn),H(S.timelineOut),S.text]),A=T.filter(S=>S.kind==="subtitle"),a=new Map;for(let S of A.flatMap(f=>f.clips)){let f=G(S);a.set(f,[...a.get(f)??[],S])}let k=A[0]??{id:w&&Dt(w)||"t1",name:typeof w?.name=="string"?w.name:"Subtitles",kind:"subtitle",index:0,clips:[]};for(let S of ti(n.dialogues,$)){let f=a.get(G(S))?.shift();if(f){f.metadata=S.metadata;continue}k.clips.push(S)}!A.length&&k.clips.length&&T.push(k);let D=[];if(Array.isArray(F?.markers))for(let S of F.markers){let f=xe(S);f&&D.push({id:typeof f.id=="string"?f.id:`m-${D.length+1}`,name:typeof f.name=="string"?f.name:`Marker ${D.length+1}`,note:typeof f.note=="string"?f.note:"",time:Re(Number(f.timeSec??0)),...typeof f.durationSec=="number"?{duration:Re(f.durationSec)}:{},color:typeof f.color=="string"?f.color:"blue",origin:f.origin==="cutbridge-downgrade"||f.origin==="relink"?f.origin:"user"})}let{shots:B,...N}=n,z={...L.length?{importWarnings:L}:{},schemaVersion:"1.0",id:typeof n.project_id=="string"?n.project_id:`manifest-${Date.now()}`,name:t?.name||typeof n.title=="string"&&n.title||"Shot Manifest Timeline",sourceFormat:"manifest",fps:l,width:I,height:x,audioSampleRate:48e3,assets:m,tracks:T,markers:D,metadata:{manifest:N,source_tool:typeof n.source_tool=="string"?n.source_tool:typeof n.source=="string"?n.source:"cutbridge",...typeof n.project_id=="string"?{project_id:n.project_id}:{}}},X=o?.durationUs;return typeof X=="number"&&Number.isSafeInteger(X)&&X!==Math.round(H(Pe(z))*1e6)&&Ge(T,_e(X)),z}function hi(e,t){let n=xe(e.metadata?.manifest)??{},i=xe(n.metadata),r=xe(i?.cutbridge),o=xe(r?.shotExtras),s=new Map(Ct(n.tracks).map(d=>[Dt(d),d])),l=new Map(Ct(r?.extraTracks).map(d=>[Dt(d),d])),p=new Map(Ct(r?.markers).map(d=>[d.id,d])),g=new Map(e.assets.map(d=>[d.id,d.mediaType])),y=typeof n.fps=="number"&&Ne(mt(n.fps))===Ne(e.fps)?n.fps:Ne(e.fps),F=Kn(e.width,e.height),I=typeof e.metadata?.source_tool=="string"?e.metadata.source_tool:void 0,x=t?.sourceTool??I??"cutbridge",m=e.tracks.find(d=>d.kind==="video"&&d.index===0)??e.tracks.find(d=>d.kind==="video"),{dialogues:c,subtitles:T}=ei(e,m?.clips??[]),h=Object.create(null),u=(m?.clips??[]).map((d,w)=>{let b=H(d.timelineIn),O=H(d.timelineOut),$=H(d.sourceIn),R=H(d.sourceOut),U=d.id||`shot-${String(w+1).padStart(3,"0")}`,P=T.get(d)??[];h[U]={...xe(o?.[U]),transitionIn:d.transitionIn,transitionOut:d.transitionOut,speedPoints:d.speedPoints,markers:d.markers,volumeDb:d.volumeDb,opacity:d.opacity,enabled:d.enabled,reelName:d.reelName,transform:d.transform,crop:d.crop,keyframes:d.keyframes,audioFade:d.audioFade,effects:d.effects};let E=g.get(d.assetId??"")==="image"||d.metadata?.media_kind==="image";return{...xe(d.metadata?.manifestShot),...E?{media_kind:"image"}:{},id:U,title:d.name,source_uri:d.sourcePath??"",source_in_s:$,source_out_s:Math.max($,R),timeline_in_s:b,timeline_out_s:O,speed:d.speed||1,transition_in:d.transitionIn?.type??"cut",transition_out:d.transitionOut?.type??"cut",prompt:typeof d.metadata?.prompt=="string"?d.metadata.prompt:null,hook:typeof d.metadata?.hook=="string"?d.metadata.hook:null,score:typeof d.metadata?.score=="number"?d.metadata.score:null,subtitles:P}}),v=[],_=[];for(let d of e.tracks){let w=d.kind==="voiceover"||d.kind==="bgm"||d.kind==="audio"?"audio":d.kind==="subtitle"?"subtitle":d.kind==="overlay"?"overlay":"video",b=d.clips.find(U=>!!U.sourcePath),O=d.kind==="voiceover"||d.kind==="bgm"?d.kind:void 0,$=d.clips.length>0&&w==="audio"?it(d.clips[0].volumeDb):void 0,R=s.get(d.id);if(s.delete(d.id),v.push({...R,id:d.id,kind:w,name:d.name,...O?{role:O}:{},...w==="audio"&&b?.sourcePath?{uri:b.sourcePath}:{},...$!==void 0?{volume:$}:{},muted:d.muted??void 0}),d!==m){let U=l.get(d.id),P=new Map(Ct(U?.clips).map(E=>[E.id,E]));_.push({...U,muted:d.muted,locked:d.locked,volumeDb:d.volumeDb,id:d.id,name:d.name,kind:d.kind,index:d.index,clips:d.clips.map(E=>({...P.get(E.id),mediaType:g.get(E.assetId??""),effects:E.effects,speedPoints:E.speedPoints,markers:E.markers,transitionIn:E.transitionIn,transitionOut:E.transitionOut,textStyle:E.textStyle,id:E.id,name:E.name,sourcePath:E.sourcePath,sourceInSec:H(E.sourceIn),sourceOutSec:H(E.sourceOut),timelineInSec:H(E.timelineIn),timelineOutSec:H(E.timelineOut),speed:E.speed,volumeDb:E.volumeDb,opacity:E.opacity,enabled:E.enabled,reelName:E.reelName,transform:E.transform,crop:E.crop,keyframes:E.keyframes,audioFade:E.audioFade,text:E.text}))})}}for(let[d,w]of s)d&&!w.uri&&!l.has(d)&&v.push({...w,id:d,kind:Nt(w).kind});let L={...n,schema_version:"1.0",source_tool:x,generated_at:typeof n.generated_at=="string"?n.generated_at:new Date().toISOString(),...typeof e.metadata?.project_id=="string"?{project_id:e.metadata.project_id}:{},title:e.name,fps:y,aspect_ratio:F,tracks:v,shots:u,dialogues:c,metadata:{...i,cutbridge:{...r,width:e.width,height:e.height,shotExtras:h,extraTracks:_,markers:e.markers.map(d=>({...p.get(d.id),durationSec:d.duration?H(d.duration):void 0,id:d.id,name:d.name,note:d.note,timeSec:H(d.time),color:d.color,origin:d.origin??"user"}))}}};return`${JSON.stringify(L,null,2)}
`}function fe(e){return e&&typeof e=="object"&&!Array.isArray(e)?e:null}function yr(e){return Array.isArray(e)?e:[]}function Gt(e,t){let n=fe(e);if(!n)return re(t.num);if(typeof n.value=="number"&&!Number.isSafeInteger(Math.round(n.value)))throw new Error("Unsafe time value in OTIO. Use a finite frame count within exact integer precision.");let i=typeof n.value=="number"&&Number.isFinite(n.value)?n.value:0,r=typeof n.rate=="number"&&Number.isFinite(n.rate)&&n.rate>0?n.rate:Ne(t),o=mt(r);return Number.isInteger(i)?ce(i,o):Re(i/r)}function yn(e,t){return{OTIO_SCHEMA:"RationalTime.1",rate:Ne(t),value:e.value*t.num/(e.rate*t.den)}}function kr(e){let t=(e??"").toUpperCase();return t==="YELLOW"?"yellow":t==="RED"?"red":t==="GREEN"?"green":t==="ORANGE"?"orange":t==="CYAN"?"cyan":t==="MAGENTA"||t==="PINK"?"pink":t==="PURPLE"?"purple":"blue"}function vr(e){switch(e){case"yellow":return"YELLOW";case"red":return"RED";case"green":return"GREEN";case"orange":return"ORANGE";case"cyan":return"CYAN";case"pink":return"MAGENTA";case"purple":return"PURPLE";default:return"BLUE"}}function yi(e){if(!e)return"";if(!e.startsWith("file://"))return e;try{let t=new URL(e),n=decodeURIComponent(t.pathname);return/^\/[A-Za-z]:\//.test(n)&&(n=n.slice(1)),n}catch{return e.replace(/^file:\/\//,"")}}function bi(e){if(!e)return"";if(/^[a-z][a-z0-9+.-]*:\/\//i.test(e))return e;let t=e.replace(/\\/g,"/");return!t.startsWith("/")&&!/^[A-Za-z]:\//.test(t)?t:`file://${(t.startsWith("/")?t:`/${t}`).split("/").map(i=>encodeURIComponent(i)).join("/").replace(/%3A/gi,":")}`}function ht(e){return yr(e).map(fe).filter(t=>t!==null)}function Ze(e,t){return typeof e.OTIO_SCHEMA=="string"&&e.OTIO_SCHEMA.startsWith(t+".")}function ki(e){let t=fe(fe(e.source_range)?.duration)?.rate;if(typeof t=="number"&&t>0)return t;for(let n of ht(e.children)){let i=ki(n);if(i)return i}}function xr(e,t,n){let i=fe(e.marked_range??e.range),r=fe(e.metadata)??{},o=typeof e.name=="string"?e.name:n;return{id:typeof r.id=="string"?r.id:n,name:o,note:typeof e.comment=="string"&&e.comment?e.comment:String(r.note??""),time:Gt(i?.start_time,t),...i?.duration?{duration:Gt(i.duration,t)}:{},color:kr(typeof e.color=="string"?e.color:void 0),origin:r.origin==="relink"?"relink":r.origin==="cutbridge-downgrade"||o.startsWith("[CutBridge]")?"cutbridge-downgrade":"user"}}function bn(e,t){return{OTIO_SCHEMA:"Marker.2",name:e.name,color:vr(e.color),comment:e.note,marked_range:{OTIO_SCHEMA:"TimeRange.1",start_time:yn(e.time,t),duration:yn(e.duration??re(t.num),t)},metadata:{id:e.id,note:e.note,origin:e.origin??"user"}}}function vi(e,t){let n=typeof e=="string"?fe(JSON.parse(e)):e;if(!n||!Ze(n,"Timeline"))throw new Error("Invalid OTIO JSON: expected OTIO_SCHEMA starting with 'Timeline.'");let i=fe(n.tracks);if(!i)throw new Error("Invalid OTIO JSON: timeline has no track stack");let r=fe(n.metadata)??{},o=fe(r.cutbridge)??{},s=fe(o.fps),l=fe(n.global_start_time),p=Number(s?.num)/Number(s?.den)||Number(r.fps)||ki(i)||30,g=mt(Number(l?.rate)||p,typeof s?.dropFrame=="boolean"?s.dropFrame:void 0),y=typeof o.width=="number"?o.width:1920,F=typeof o.height=="number"?o.height:1080,I=re(g.num),x=a=>Gt(a,g),m=[],c=new Map,T=[],h=[],u=0,v=a=>ht(a).map(k=>xr(k,g,`m-${++u}`)),_=[],L=0,d=0,w=0,b=0;function O(a,k,D){let B=fe(a.metadata)??{},N=fe(B.cutbridge)??{};b++;let z=typeof N.id=="string"?N.id:`otio-c-${b}`,X=fe(a.media_references),S=typeof a.active_media_reference_key=="string"?a.active_media_reference_key:"DEFAULT_MEDIA",f=X&&!fe(X[S])?Object.keys(X)[0]??S:S,M=fe(X?.[f])??fe(a.media_reference);f!==S&&h.push({category:"media",feature:"Missing active reference",clipId:z,severity:"red",message:`${z}: missing "${S}", using "${f}" for inspection.`}),X&&Object.keys(X).length>1&&h.push({category:"media",feature:"Alternate media references",preservedIn:"otio",clipId:z,message:`${z}: only active key "${f}" is mapped outside OTIO. Other keys: ${Object.keys(X).filter(Ee=>Ee!==f).join(", ")}.`});let j=fe(M?.available_range),W=fe(a.source_range)??j,Y=x(W?.start_time),K=x(W?.duration);W?.duration||h.push({category:"cuts",severity:"red",feature:"Unknown clip duration",clipId:z,message:`${z} has neither a source range nor an available range.`});let q=1,ee=[];for(let[Ee,we]of ht(a.effects).entries()){if(we.enabled!==!1&&(Ze(we,"FreezeFrame")||Ze(we,"LinearTimeWarp"))){q*=Ze(we,"FreezeFrame")?0:Number(we.time_scalar??1);continue}ee.push({id:`${z}-effect-${Ee}`,name:String(we.name||we.effect_name||we.OTIO_SCHEMA),category:"effect",sourceFormat:"otio",params:we})}q<0&&h.push({category:"speed",feature:"Reverse playback",clipId:z,message:`${z}: the negative scalar is retained in OTIO, but reverse sampling is approximated in the flat source range.`});let ne=q===0?ce(1,g):Be(K,Math.abs(q)),ae=le(Y,ne),se=typeof M?.target_url=="string"&&M.target_url?yi(M.target_url):void 0,de=fe(M?.metadata),ge=fe(M?.parameters),be=typeof N.text=="string"?N.text:typeof ge?.text=="string"?ge.text:void 0,ie;if(se){let Ee=k==="audio"||k==="voiceover"||k==="bgm",we=Ee?"audio":N.mediaType==="image"?"image":"video",Oe=`${we}:${se}`;ie=c.get(Oe),ie?j?.duration||(ie.duration=We(ie.duration,ae)):(ie={id:`asset-${m.length+1}`,name:String(M?.name||Ue(se)||z),path:se,mediaType:we,reelName:String(de?.reel_name||fe(de?.Resolve)?.ReelName||Fe(se)),duration:j?.duration?x(j.duration):ae,width:Ee?void 0:y,height:Ee?void 0:F,hasVideo:!Ee,hasAudio:we!=="image"},m.push(ie),c.set(Oe,ie))}else be||h.push({category:"media",feature:"No directly relinkable media",clipId:z,message:`${z}: ${M?.OTIO_SCHEMA??"missing reference"} has no target URL.`,severity:!M||Ze(M,"MissingReference")?"red":"yellow"});let $e=[...ee,...Array.isArray(N.effects)?N.effects:[]],Ce=v(a.markers);return{id:z,name:String(a.name||be||ie?.name||z),assetId:ie?.id,sourcePath:se,reelName:typeof N.reelName=="string"?N.reelName:ie?.reelName,sourceIn:Y,sourceOut:ae,timelineIn:D,timelineOut:le(D,K),speed:q,volumeDb:typeof N.volumeDb=="number"?N.volumeDb:0,opacity:typeof N.opacity=="number"?N.opacity:1,enabled:a.enabled!==!1,...fe(N.transform)?{transform:N.transform}:{},...fe(N.crop)?{crop:N.crop}:{},...fe(N.keyframes)?{keyframes:N.keyframes}:{},...fe(N.audioFade)?{audioFade:N.audioFade}:{},...be?{text:be}:{},...$e.length?{effects:$e}:{},...Ce.length?{markers:Ce}:{},metadata:{otioMediaReferences:X??(M?{[f]:M}:void 0),activeMediaReferenceKey:f,otioMetadata:B,...be&&fe(N.dialogue)?{dialogue:N.dialogue}:{}}}}function $(a,k,D){for(let K of ht(a.effects))h.push({category:"effects",feature:"Container effect omitted",message:`${a.name||a.OTIO_SCHEMA}: ${K.name||K.effect_name||K.OTIO_SCHEMA} is not a clip effect.`});let B=fe(a.source_range);if(!B?.duration)return D(k);let N=x(B.start_time),z=x(B.duration);if(J(le(N,z),I)<0)return h.push({category:"cuts",feature:"Container trim",message:`${a.name||a.OTIO_SCHEMA}: the entire source window precedes this container. Review its time origin.`}),D(k);let X=le(k,z),S=T.length,f=_.length,M=D(te(k,N));if(!N.value&&J(X,M)===0)return X;let j=K=>J(K,k)>=0&&J(K,X)<0,W=T.slice(S);for(let K of W)K.clips=K.clips.filter(q=>{if(J(q.timelineOut,k)<=0||J(q.timelineIn,X)>=0)return!1;let ee=We(k,q.timelineIn),ne=ot(X,q.timelineOut),ae=te(ee,q.timelineIn),se=te(q.timelineOut,ne);ae.value&&delete q.transitionIn,se.value&&delete q.transitionOut,q.speed!==0&&(ae.value||se.value)&&(q.sourceIn=le(q.sourceIn,Be(q.speed>0?ae:se,Math.abs(q.speed))),q.sourceOut=te(q.sourceOut,Be(q.speed>0?se:ae,Math.abs(q.speed)))),q.timelineIn=ee,q.timelineOut=ne;for(let de of["transitionIn","transitionOut"]){let ge=q[de];if(!ge?.inOffset||!ge.outOffset)continue;let be=de==="transitionIn"?ee:ne,ie=ot(ge.inOffset,te(be,k)),$e=ot(ge.outOffset,te(X,be)),Ce=le(ie,$e);J(Ce,ge.duration)!==0&&(q[de]=Ce.value?{...ge,inOffset:ie,outOffset:$e,duration:Ce}:void 0,h.push({category:"transitions",feature:"Transition trimmed at container edge",clipId:q.id,message:`${q.name}: review the portion of ${ge.type} inside the parent trim.`}))}return!0}),K.markers=K.markers?.filter(q=>j(q.time)),delete K.trailingGap;let Y=_.splice(f);return _.push(...Y.filter(K=>j(K.time))),W.length&&Ge(W,X),X}function R(a,k,D=!1){return $(a,k,B=>U(a,B,D))}function U(a,k,D){let B=fe(a.metadata)??{},N=fe(B.cutbridge)??{},z=String(a.name??""),X;typeof N.kind=="string"?X=N.kind:a.kind==="Audio"?X=/bgm|music/i.test(z)?"bgm":/voice|vo/i.test(z)?"voiceover":"audio":/sub|caption|text/i.test(z)?X="subtitle":X=L===0?"video":"overlay";let S=X==="video"||X==="overlay"?L++:X==="subtitle"?w++:d++,f={id:typeof N.id=="string"?N.id:`otio-t-${T.length+1}`,name:z||`${X.toUpperCase()} ${S+1}`,kind:X,index:typeof N.index=="number"?N.index:S,muted:D||a.enabled===!1,clips:[],markers:v(a.markers).map(q=>({...q,time:le(k,q.time)})),metadata:{otioMetadata:B}};T.push(f);let M=k,j,W;for(let q of ht(a.children)){if(Ze(q,"Transition")){let ee=x(q.in_offset),ne=x(q.out_offset);j={type:String(q.transition_type??"SMPTE_Dissolve"),duration:le(ee,ne),inOffset:ee,outOffset:ne},W?W.transitionOut=j:h.push({category:"transitions",feature:"Unanchored transition",message:`${f.name} ${j.type} has no preceding clip. Its placement may change.`});continue}if(Ze(q,"Clip")){let ee=O(q,X,M);j&&(ee.transitionIn=j),f.clips.push(ee),W=ee,M=ee.timelineOut}else W=void 0,Ze(q,"Gap")?(M=le(M,x(fe(q.source_range)?.duration)),ht(q.markers).length&&h.push({category:"markers",feature:"Gap markers omitted",message:`${f.name}: ${ht(q.markers).map(ee=>ee.name).join(", ")}.`})):Ze(q,"Stack")||Ze(q,"Track")?M=P(q,M,f.muted):(h.push({category:"cuts",feature:"Unsupported OTIO item",severity:"red",message:`${f.name}: omitted ${q.OTIO_SCHEMA}.`}),M=le(M,x(fe(q.source_range)?.duration)));j=void 0}j&&h.push({category:"transitions",feature:"End transition",message:`${f.name} ends with ${j.type}. Verify the final handle.`});let Y=f.clips.at(-1)?.timelineOut??I;J(M,Y)>0&&(f.trailingGap=te(M,Y));let K=f.clips[0]?.transitionIn?.inOffset;return K&&J(f.clips[0].timelineIn,k)===0&&(M=le(M,K)),j?.outOffset&&(M=le(M,j.outOffset)),M}function P(a,k,D=!1){return h.push({category:"tracks",feature:"Nested OTIO Stack / Track flattened",message:`${a.name||a.OTIO_SCHEMA} at ${H(k)}s expands to absolute tracks; parent grouping is lost.`}),Ze(a,"Track")?R(a,k,D):E(a,k,D)}function E(a,k,D=!1){return $(a,k,B=>G(a,B,D))}function G(a,k,D){for(let N of v(a.markers))_.push({...N,time:le(k,N.time)});let B=k;for(let N of ht(a.children)){let z=D||a.enabled===!1,X=Ze(N,"Track")?R(N,k,z):Ze(N,"Stack")?P(N,k,z):R({kind:"Video",children:[N]},k,z);B=We(B,X)}return B}let A=E(i,I);return Ge(T,A),_.push(...v(n.markers)),{schemaVersion:"1.0",id:typeof o.id=="string"?o.id:`otio-${Date.now()}`,name:t?.name||String(n.name||"OTIO Timeline"),sourceFormat:"otio",fps:g,width:y,height:F,audioSampleRate:48e3,...l?{startTimecode:oe(x(l),g)}:{},assets:m,tracks:T,markers:_,importWarnings:h,metadata:{otioGlobalStart:l,otioMetadata:r,otioStackMetadata:i.metadata}}}function _r(e){let t=[{...e,clips:[]}];for(let n of[...e.clips].sort((i,r)=>J(i.timelineIn,r.timelineIn))){let i=t.find(r=>!r.clips.length||J(r.clips.at(-1).timelineOut,n.timelineIn)<=0);i?i.clips.push(n):t.push({...e,id:e.id+"-lane-"+(t.length+1),name:e.name+" "+(t.length+1),index:e.index+t.length,clips:[n],markers:[],trailingGap:void 0})}if(t.length>1&&e.trailingGap){let n=t.reduce((i,r)=>J(i.clips.at(-1).timelineOut,r.clips.at(-1).timelineOut)>=0?i:r);delete t[0].trailingGap,n.trailingGap=e.trailingGap}return t}function xi(e){let t=e.fps,n=re(t.num),i=x=>yn(x,t),r=(x,m)=>({OTIO_SCHEMA:"TimeRange.1",start_time:i(x),duration:i(m)}),o=x=>({OTIO_SCHEMA:"Gap.1",name:"",source_range:r(n,x),effects:[],markers:[],metadata:{}}),s=new Map(e.assets.map(x=>[x.id,x])),l=(x,m)=>{let c=x.inOffset??(x.outOffset?te(x.duration,x.outOffset):m==="tail"?x.duration:m==="head"?n:Be(x.duration,.5));return{OTIO_SCHEMA:"Transition.1",name:x.type,transition_type:x.type,in_offset:i(c),out_offset:i(x.outOffset??te(x.duration,c)),metadata:{}}},p=e.tracks.flatMap(_r).map(x=>{let m=x.kind==="audio"||x.kind==="voiceover"||x.kind==="bgm",c=[],T=n,h=x.clips;for(let v=0;v<h.length;v++){let _=h[v],L=J(_.timelineIn,T)>0;L&&c.push(o(te(_.timelineIn,T))),_.transitionIn&&(L||!h[v-1]?.transitionOut)&&c.push(l(_.transitionIn,c.length?void 0:"head"));let d=s.get(_.assetId??""),w=[];if(_.speed!==1){let A=_.speed===0?"FreezeFrame":"LinearTimeWarp";w.push({OTIO_SCHEMA:A+".1",name:A,effect_name:A,time_scalar:_.speed,enabled:!0,metadata:{}})}let b=[];for(let A of _.effects??[])A.sourceFormat==="otio"&&A.params?.OTIO_SCHEMA?w.push(A.params):b.push(A);let O=_.sourcePath||d?.path||"",$=_.reelName||d?.reelName||(O?Fe(O):void 0),R=String(_.metadata?.activeMediaReferenceKey||"DEFAULT_MEDIA"),U=fe(_.metadata?.otioMediaReferences)??{},P=fe(U[R]),E;O?P&&typeof P.target_url=="string"?E=yi(P.target_url)===O?P:{...P,target_url:bi(O)}:E={OTIO_SCHEMA:"ExternalReference.1",name:d?.name||_.name,target_url:bi(O),available_range:r(n,We(d?.duration??n,_.sourceOut)),metadata:$?{reel_name:$,Resolve:{ReelName:$}}:{}}:_.text!==void 0?E={OTIO_SCHEMA:"GeneratorReference.1",name:"Text",generator_kind:"Text",metadata:{},...P,parameters:{...fe(P?.parameters),text:_.text}}:E=P??{OTIO_SCHEMA:"MissingReference.1",name:_.name,metadata:{}};let G=fe(_.metadata?.otioMetadata);if(c.push({OTIO_SCHEMA:"Clip.2",name:_.name,enabled:_.enabled,source_range:r(_.sourceIn,ut(_)),media_references:{...U,[R]:E},active_media_reference_key:R,effects:w,markers:(_.markers??[]).map(A=>bn(A,t)),metadata:{...G,cutbridge:{...fe(G?.cutbridge),id:_.id,volumeDb:_.volumeDb,opacity:_.opacity,reelName:$,mediaType:d?.mediaType,transform:_.transform,crop:Le(_.crop)?_.crop:void 0,keyframes:ct(_.keyframes)?_.keyframes:void 0,audioFade:Ke(_.audioFade)?_.audioFade:void 0,text:_.text,dialogue:_.text?Xt(_):void 0,effects:b.length?b:void 0}}}),_.transitionOut){let A=v===h.length-1&&!x.trailingGap?.value;c.push(l(_.transitionOut,A?"tail":void 0))}T=_.timelineOut}x.trailingGap?.value&&c.push(o(x.trailingGap));let u=fe(x.metadata?.otioMetadata);return{OTIO_SCHEMA:"Track.1",name:x.name,kind:m?"Audio":"Video",enabled:!x.muted,children:c,effects:[],markers:(x.markers??[]).map(v=>bn(v,t)),metadata:{...u,cutbridge:{...fe(u?.cutbridge),id:x.id,kind:x.kind,index:x.index}}}}),g=fe(e.metadata?.otioMetadata),y=fe(e.metadata?.otioGlobalStart),F=y?Gt(y,t):e.startTimecode?ze(e.startTimecode,t):n,I={OTIO_SCHEMA:"Timeline.1",name:e.name,global_start_time:i(F),tracks:{OTIO_SCHEMA:"Stack.1",name:"tracks",children:p,effects:[],markers:e.markers.map(x=>bn(x,t)),metadata:fe(e.metadata?.otioStackMetadata)??{}},metadata:{...g,cutbridge:{...fe(g?.cutbridge),id:e.id,width:e.width,height:e.height,fps:e.fps}}};return`${JSON.stringify(I,null,2)}
`}function _i(e){if(!e)return;let t=e.trim().replace(/^&H/i,"").replace(/&$/,"");if(t.length===8){let n=t.slice(2,4),i=t.slice(4,6);return`#${t.slice(6,8)}${i}${n}`.toUpperCase()}if(t.length===6){let n=t.slice(0,2),i=t.slice(2,4);return`#${t.slice(4,6)}${i}${n}`.toUpperCase()}}function kn(e){if(!e)return"&H00FFFFFF";let t=e.trim().replace(/^#/,"");if(t.length!==6)return"&H00FFFFFF";let n=t.slice(0,2).toUpperCase(),i=t.slice(2,4).toUpperCase();return`&H00${t.slice(4,6).toUpperCase()}${i}${n}`}function Tr(e){let n=e.replace(/^\uFEFF/,"").replace(/\r\n/g,`
`).replace(/\r/g,`
`).split(/\n{2,}/),i=[],r=0;for(let o of n){let s=o.split(`
`).map(c=>c.trimEnd()).filter(c=>c.trim().length>0);if(s.length<2)continue;let l=0;/^\d+$/.test(s[0].trim())&&(l=1);let p=s[l];if(!p||!p.includes("-->"))continue;let g=p.match(/(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}|\d{1,2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}|\d{1,2}:\d{2}[,.]\d{1,3})/);if(!g)continue;let y=Et(g[1]),F=Et(g[2]);if(J(F,y)<=0)continue;let x=s.slice(l+1).join(`
`).trim();if(!x)continue;r++;let m=te(F,y);i.push({id:`sub-${String(r).padStart(3,"0")}`,name:x.split(`
`)[0].slice(0,40),sourceIn:re(1e3),sourceOut:m,timelineIn:y,timelineOut:F,speed:1,volumeDb:0,opacity:1,enabled:!0,text:x})}return i}function Sr(e){let n=e.replace(/^\uFEFF/,"").replace(/\r\n/g,`
`).replace(/\r/g,`
`).split(/\n{2,}/),i=[],r=0;for(let o of n){let s=o.trim();if(!s||/^WEBVTT\b/i.test(s)||/^NOTE\b/i.test(s)||/^STYLE\b/i.test(s))continue;let l=s.split(`
`),p=l.findIndex(u=>u.includes("-->"));if(p===-1)continue;let y=l[p].match(/(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3}|\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3}|\d{1,2}:\d{2}[.,]\d{1,3})/);if(!y)continue;let F=Et(y[1]),I=Et(y[2]);if(J(I,F)<=0)continue;let x=l.slice(p+1).join(`
`).trim();if(!x)continue;let m,c=x.match(/^<v\s+([^>]+)>([\s\S]*?)(?:<\/v>)?$/i),T=x;if(c&&(m=c[1].trim(),T=c[2].trim()),T=T.replace(/<\/?(?:c|b|i|u|ruby|rt|lang)[^>]*>/gi,"").trim(),!T)continue;r++;let h=te(I,F);i.push({id:`sub-${String(r).padStart(3,"0")}`,name:T.split(`
`)[0].slice(0,40),sourceIn:re(1e3),sourceOut:h,timelineIn:F,timelineOut:I,speed:1,volumeDb:0,opacity:1,enabled:!0,text:T,...m?{textStyle:{speaker:m}}:{}})}return i}function Mr(e){let t=e.replace(/^\uFEFF/,"").replace(/\r\n/g,`
`).replace(/\r/g,`
`).split(`
`),n="",i=[],r=[],o=new Map,s=[],l=0;for(let p of t){let g=p.trim();if(!g||g.startsWith(";"))continue;let y=g.match(/^\[(.+)\]$/);if(y){n=y[1].trim().toLowerCase();continue}if(n==="v4+ styles"||n==="v4 styles"){if(/^Format:/i.test(g))i=g.replace(/^Format:\s*/i,"").split(",").map(F=>F.trim().toLowerCase());else if(/^Style:/i.test(g)){let F=g.replace(/^Style:\s*/i,"").split(",").map(u=>u.trim()),I=u=>{let v=i.indexOf(u);return v>=0?F[v]:void 0},x=I("name")||"Default",m=Number(I("fontsize")),c=_i(I("primarycolour")),T=I("bold"),h=T==="-1"||T==="1"||T?.toLowerCase()==="true";o.set(x,{...Number.isFinite(m)&&m>0?{fontSize:m}:{},...c?{color:c}:{},...T!==void 0?{bold:h}:{}})}continue}if(n==="events"){if(/^Format:/i.test(g))r=g.replace(/^Format:\s*/i,"").split(",").map(F=>F.trim().toLowerCase());else if(/^Dialogue:/i.test(g)){let F=g.replace(/^Dialogue:\s*/i,""),I=r.length>0?r:["layer","start","end","style","name","marginl","marginr","marginv","effect","text"],x=[],m=0;for(let P=0;P<I.length-1;P++){let E=F.indexOf(",",m);if(E===-1)break;x.push(F.slice(m,E).trim()),m=E+1}x.push(F.slice(m));let c=P=>{let E=I.indexOf(P);return E>=0&&E<x.length?x[E]:""},T=c("start"),h=c("end"),u=c("style")||"Default",v=c("name").trim(),_=c("text");if(!T||!h||!_)continue;let L,d;try{L=cn(T),d=cn(h)}catch{continue}if(J(d,L)<=0)continue;let w={...o.get(u)??{}},b=_.match(/\{[^}]*\\b([01])[^}]*\}/);b&&(w.bold=b[1]==="1");let O=_.match(/\{[^}]*\\(?:1?c)(&H[0-9a-fA-F]{6,8}&?)[^}]*\}/);if(O){let P=_i(O[1]);P&&(w.color=P)}let $=_.match(/\{[^}]*\\fs(\d+(?:\.\d+)?)[^}]*\}/);if($){let P=Number($[1]);Number.isFinite(P)&&P>0&&(w.fontSize=P)}v&&(w.speaker=v);let R=_.replace(/\{[^}]*\}/g,"").replace(/\\N/g,`
`).replace(/\\n/g,`
`).replace(/\\h/g," ").trim();if(!R)continue;l++;let U=te(d,L);s.push({id:`sub-${String(l).padStart(3,"0")}`,name:R.split(`
`)[0].slice(0,40),sourceIn:re(100),sourceOut:U,timelineIn:L,timelineOut:d,speed:1,volumeDb:0,opacity:1,enabled:!0,text:R,...Object.keys(w).length>0?{textStyle:w}:{}})}}}return s}function Ti(e,t,n){let i=t==="ass"?Mr(e):t==="vtt"?Sr(e):Tr(e),r=n?.fps??{num:30,den:1,dropFrame:!1};return{schemaVersion:"1.0",id:`subtitles-${t}`,name:n?.name??`Subtitles (${t.toUpperCase()})`,sourceFormat:t,fps:r,width:1920,height:1080,assets:[],tracks:[{id:"t1",name:"Subtitles",kind:"subtitle",index:0,clips:i}],markers:[]}}function Si(e){let t=gt(e);return t.length===0?"":t.map((n,i)=>{let r=$t(n.timelineIn,","),o=$t(n.timelineOut,",");return`${i+1}
${r} --> ${o}
${(n.text??"").trim()}`}).join(`

`)+`
`}function Mi(e){let t=gt(e),n=["WEBVTT",""];for(let i=0;i<t.length;i++){let r=t[i],o=$t(r.timelineIn,"."),s=$t(r.timelineOut,"."),l=r.textStyle?.speaker,p=(r.text??"").trim(),g=l?`<v ${l}>${p}</v>`:p;n.push(`${i+1}`),n.push(`${o} --> ${s}`),n.push(g),n.push("")}return n.join(`
`)}function Ii(e){let t=gt(e),n=t.find(l=>l.textStyle)?.textStyle,i=n?.fontSize?Math.round(n.fontSize<16?n.fontSize*6:n.fontSize):52,r=kn(n?.color),o=n?.bold===!1?0:-1,s=["[Script Info]","; Exported by CutBridge v0.8.0",`Title: ${e.name}`,"ScriptType: v4.00+","WrapStyle: 0","ScaledBorderAndShadow: yes",`PlayResX: ${e.width||1920}`,`PlayResY: ${e.height||1080}`,"","[V4+ Styles]","Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",`Style: Default,Arial,${i},${r},&H000000FF,&H0009090B,&H8009090B,${o},0,0,0,100,100,0,0,1,2.5,1,2,48,48,54,1`,"","[Events]","Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"];for(let l of t){let p=on(l.timelineIn),g=on(l.timelineOut),y=(l.textStyle?.speaker??"").replace(/,/g," "),F=[];l.textStyle?.color&&kn(l.textStyle.color)!==r&&F.push(`\\c${kn(l.textStyle.color)}&`),l.textStyle?.bold!==void 0&&(l.textStyle.bold?-1:0)!==o&&F.push(`\\b${l.textStyle.bold?1:0}`);let I=F.length>0?`{${F.join("")}}`:"",x=(l.text??"").trim().replace(/\r?\n/g,"\\N");s.push(`Dialogue: 0,${p},${g},Default,${y},0,0,0,,${I}${x}`)}return`${s.join(`
`)}
`}function Ir(e){if(!e)return"";let t=e.trim();if(!t.startsWith("file://"))return t;try{let n=new URL(t),i=decodeURIComponent(n.pathname);return/^\/[A-Za-z]:\//.test(i)&&(i=i.slice(1)),i}catch{return decodeURIComponent(t.replace(/^file:\/\/localhost/,"").replace(/^file:\/\//,""))}}function Cr(e){if(!e)return"file://localhost/untitled.mp4";if(e.startsWith("file://")||/^https?:\/\//i.test(e))return e;let t=e.replace(/\\/g,"/");return`file://localhost${(t.startsWith("/")?t:`/${t}`).split("/").map(r=>encodeURIComponent(r)).join("/").replace(/%3A/gi,":")}`}function Ci(e){let t=Number(V(e,"timebase")??"30")||30;return(V(e,"ntsc")??"FALSE").toUpperCase()==="TRUE"?{num:t*1e3,den:1001,dropFrame:t===30||t===60}:{num:t,den:1,dropFrame:!1}}function dt(e){let t=Pn(e),n=Math.round(t?e.num/1e3:e.num/e.den);return C("rate",{},[C("timebase",{},String(n)),C("ntsc",{},t?"TRUE":"FALSE")])}function wr(e){switch(e){case"yellow":return{r:245,g:196,b:24};case"red":return{r:235,g:77,b:75};case"green":return{r:46,g:204,b:113};case"orange":return{r:243,g:156,b:18};case"purple":return{r:155,g:89,b:182};case"cyan":return{r:0,g:206,b:209};case"pink":return{r:253,g:121,b:168};default:return{r:59,g:130,b:246}}}function Rr(e,t){if(t.startsWith("[CutBridge]"))return"yellow";if(!e)return"blue";let n=Number(V(e,"red")??"59"),i=Number(V(e,"green")??"130"),r=Number(V(e,"blue")??"246");return n>200&&i>170&&r<80?"yellow":n>200&&i<110&&r<110?"red":i>170&&n<110?"green":n>200&&i>110&&r<80?"orange":n>130&&r>150?"purple":i>170&&r>170?"cyan":"blue"}function wi(e,t,n,i){let r=1,o=1,s=0,l,p,g={},y,F=(I,x)=>{if(!I)return[];let m=[];for(let c of me(I,"keyframe")){let T=Number(V(c,"when")??"0"),h=Number(V(c,"value")??"NaN");if(!Number.isFinite(T)||!Number.isFinite(h))continue;let u=Math.max(0,T-n);m.push({offset:ce(u,t),value:x(h),interpolation:"linear"})}return m};for(let I of me(e,"filter")){let x=Z(I,"effect");if(!x)continue;let m=(V(x,"effectid")??"").toLowerCase(),c=me(x,"parameter");if(m==="timeremap"){let T=c.find(u=>(V(u,"parameterid")??"").toLowerCase()==="speed"),h=Number(V(T,"value")??"100");Number.isFinite(h)&&h>0&&(r=Math.round(h/100*1e4)/1e4)}else if(m==="opacity"){let T=c.find(v=>(V(v,"parameterid")??"").toLowerCase()==="opacity"),h=Number(V(T,"value")??"100");Number.isFinite(h)&&(o=Math.max(0,Math.min(1,h/100)));let u=F(T,v=>Math.max(0,Math.min(1,v/100)));u.length>0&&(g.opacity=u)}else if(m==="audiolevels"){let T=c.find(v=>(V(v,"parameterid")??"").toLowerCase()==="level"),h=Number(V(T,"value")??"1");Number.isFinite(h)&&(s=nt(h));let u=F(T,v=>nt(v));if(u.length>0){g.volumeDb=u;let v=u[0],_=u[1],L=u[u.length-1],d=u[u.length-2],w={};if(_&&pe(v.offset,t)<=1&&v.value<=-60&&_.value>-40&&(w.fadeIn=_.offset),d&&i>0&&Math.abs(pe(L.offset,t)-i)<=2&&L.value<=-60&&d.value>-40){let b=te(L.offset,d.offset);H(b)>0&&(w.fadeOut=b)}Ke(w)&&(y=w)}}else if(m==="crop"){let T=u=>{let v=c.find(L=>(V(L,"parameterid")??"").toLowerCase()===u),_=Number(V(v,"value")??"0");return Number.isFinite(_)&&_>0?Math.round(Math.min(100,_)*100)/1e4:0},h={left:T("left"),right:T("right"),top:T("top"),bottom:T("bottom")};Le(h)&&(p=h)}else if(m==="basic"){let T=c.find($=>(V($,"parameterid")??"").toLowerCase()==="scale"),h=c.find($=>(V($,"parameterid")??"").toLowerCase()==="rotation"),u=c.find($=>(V($,"parameterid")??"").toLowerCase()==="center"),v=Z(u,"value"),_=Number(V(T,"value")??"100")/100,L=Number(V(h,"value")??"0"),d=Number(V(v,"horiz")??"0"),w=Number(V(v,"vert")??"0");l={x:Number.isFinite(d)?d:0,y:Number.isFinite(w)?w:0,scaleX:Number.isFinite(_)?_:1,scaleY:Number.isFinite(_)?_:1,rotation:Number.isFinite(L)?L:0};let b=F(T,$=>Math.round($/100*1e4)/1e4);b.length>0&&(g.scaleX=b,g.scaleY=b.map($=>({...$})));let O=F(h,$=>$);if(O.length>0&&(g.rotation=O),u){let $=[],R=[];for(let U of me(u,"keyframe")){let P=Number(V(U,"when")??"0"),E=Z(U,"value"),G=Number(V(E,"horiz")??"NaN"),A=Number(V(E,"vert")??"NaN"),a=ce(Math.max(0,P-n),t);Number.isFinite(G)&&$.push({offset:a,value:G,interpolation:"linear"}),Number.isFinite(A)&&R.push({offset:a,value:A,interpolation:"linear"})}$.length>0&&(g.positionX=$),R.length>0&&(g.positionY=R)}}}return{speed:r,opacity:o,volumeDb:s,transform:l,crop:p,keyframes:ct(g)?g:void 0,audioFade:y}}function Ri(e,t){let n=It(e);if(n.tag!=="xmeml")throw new Error(`Expected <xmeml> root element, got <${n.tag}>`);let i=Z(n,"sequence");if(!i){let P=Z(n,"project"),E=Z(P,"children");i=Z(E,"sequence")}if(!i)throw new Error("xmeml document does not contain a <sequence> element");let r=Ci(Z(i,"rate")),o=Z(i,"timecode"),s=V(o,"displayformat")?.toUpperCase();(s==="NDF"||s==="DF")&&(r.dropFrame=s==="DF");let l=V(o,"string"),p=V(o,"frame"),g;if(l){let P=r.dropFrame?l.replace(/:(\d{2})$/,";$1"):l;if(g=oe(ze(P,r),r),g!==P.padStart(11,"0"))throw new Error("Invalid SMPTE timecode in the FCP7 sequence. Check the frame number and DF setting.")}else if(p!==void 0){if(!Number.isSafeInteger(Number(p))||Number(p)<0)throw new Error("Invalid SMPTE timecode in the FCP7 sequence. Check the start frame.");g=oe(ce(Number(p),r),r)}let y=Z(i,"media"),F=Z(y,"video"),I=Z(y,"audio"),x=Z(Z(F,"format"),"samplecharacteristics"),m=Number(V(x,"width")??"1920")||1920,c=Number(V(x,"height")??"1080")||1080,T=[],h=new Map,u=[],v=[],_=[];function L(P){let E=P.attrs.id??V(P,"name")??"clipitem";function G(D,B,N){_.push({category:D,feature:B,clipId:E,message:`${E}: ${N}`,severity:D==="cuts"?"red":"yellow"})}Z(P,"sequence")&&G("cuts","Nested sequence omitted","Flatten the sequence before conversion."),Z(P,"link")&&G("tracks","Clip links omitted","Linked edits will be independent.");let A=V(Z(P,"sourcetrack"),"trackindex");A&&A!=="1"&&G("audio","Source channel routing changed",`Source track ${A} is not mapped.`);let a=Z(Z(Z(P,"file"),"media"),"audio"),k=Number(V(a,"channelcount"));k>2&&G("audio","Multichannel source",`${k} channels are projected to stereo.`);for(let D of me(P,"marker"))G("markers","Clip marker omitted",V(D,"name")??"unnamed marker");for(let D of me(P,"filter")){let B=Z(D,"effect"),N=V(B,"effectid")?.toLowerCase()??"";["timeremap","opacity","audiolevels","crop","basic"].includes(N)||G("effects","xmeml filter omitted",N||V(B,"name")||"unnamed filter");for(let z of me(B,"parameter")){let X=V(z,"parameterid")??"",S=me(z,"keyframe");S.length&&(!["opacity","level","scale","center","rotation"].includes(X)||S.some(f=>Z(f,"interp")||Z(f,"inbez")||Z(f,"outbez")))&&G("keyframes","xmeml animation simplified",`${N}.${X} has ${S.length} unsupported or non-linear keys.`)}}}for(let P of[F,I])for(let E of me(P,"track"))for(let G of me(E,"clipitem"))L(G);function d(P,E){if(!P)return;let G=P.attrs.id??"";if(G&&h.has(G))return h.get(G);let A=V(P,"pathurl"),a=Ir(A),k=V(P,"name")||(a?Ue(a):G||"Untitled"),D=Z(P,"rate")?Ci(Z(P,"rate")):r,B=Number(V(P,"duration")??"300")||300,N=Z(P,"timecode"),z=V(Z(N,"reel"),"name")||Fe(a||k,T.length+1),X=G||`file-${T.length+1}`,S={id:X,name:k,path:a,reelName:z,mediaType:E==="video"&&/\.(png|jpe?g|webp|tiff?|heic|avif|bmp)$/i.test(a)?"image":E,duration:ce(B,D),fps:D,width:E==="video"?m:void 0,height:E==="video"?c:void 0,hasVideo:E==="video",hasAudio:!0};return T.push(S),h.set(X,S),S}let w=me(F,"track"),b=0,O=0;for(let P of w){let E=me(P,"clipitem"),G=me(P,"generatoritem");if(G.length>0){let k=[];for(let D of G){let B=Number(V(D,"start")??"0"),N=Number(V(D,"end")??"0");if(N<=B)continue;let z=Z(D,"effect"),S=me(z,"parameter").find(W=>(V(W,"parameterid")??"").toLowerCase()==="str"),f=(V(S,"value")??V(D,"name")??"").trim();if(!f)continue;let M=ce(B,r),j=ce(N,r);k.push({id:D.attrs.id||`sub-${k.length+1}`,name:f.split(`
`)[0].slice(0,40),sourceIn:re(r.num),sourceOut:ce(N-B,r),timelineIn:M,timelineOut:j,speed:1,volumeDb:0,opacity:1,enabled:(V(D,"enabled")??"TRUE").toUpperCase()!=="FALSE",text:f})}if(k.length>0&&(u.push({id:`t${O+1}`,name:O===0?"T1 Subtitles":`T${O+1} Subtitles`,kind:"subtitle",index:O,clips:k}),O++),!E.length)continue}let A=[];for(let k of E){let D=Number(V(k,"start")??"0"),B=Number(V(k,"end")??"0");if(B<=D)continue;let N=Number(V(k,"in")??"0"),z=Number(V(k,"out")??String(B-D)),X=d(Z(k,"file"),"video"),S=wi(k,r,Math.max(0,N),B-D);A.push({id:k.attrs.id||`v-${b}-${A.length+1}`,name:V(k,"name")||X?.name||`Clip ${A.length+1}`,assetId:X?.id,sourcePath:X?.path,reelName:X?.reelName??Fe(X?.path||V(k,"name")||`v-${A.length+1}`),sourceIn:ce(Math.max(0,N),r),sourceOut:ce(Math.max(N+1,z),r),timelineIn:ce(D,r),timelineOut:ce(B,r),speed:S.speed,volumeDb:S.volumeDb,opacity:S.opacity,enabled:(V(k,"enabled")??"TRUE").toUpperCase()!=="FALSE",transform:S.transform,...S.crop?{crop:S.crop}:{},...S.keyframes?{keyframes:S.keyframes}:{},...S.audioFade?{audioFade:S.audioFade}:{}})}for(let k of me(P,"transitionitem")){let D=Number(V(k,"start")??"0"),B=Number(V(k,"end")??"0");if(B<=D)continue;let N=Z(k,"effect"),z=V(N,"name")||V(N,"effectid")||"Cross Dissolve",X=P.children[P.children.indexOf(k)-1],S=X?.tag==="clipitem"?Number(V(X,"end")):NaN,f=S>=D&&S<=B?S:Math.round((D+B)/2),M={type:z,duration:ce(B-D,r),inOffset:ce(f-D,r),outOffset:ce(B-f,r)};for(let j of A)pe(j.timelineOut,r)===f&&(j.transitionOut=M),pe(j.timelineIn,r)===f&&(j.transitionIn=M)}let a=b===0?"video":"overlay";u.push({id:`v${b+1}`,name:b===0?"V1 Main":`V${b+1} Overlay`,kind:a,index:b,clips:A}),b++}let $=me(I,"track"),R=0;for(let P of $){let E=me(P,"clipitem"),G=[];for(let A of E){let a=Number(V(A,"start")??"0"),k=Number(V(A,"end")??"0");if(k<=a)continue;let D=Number(V(A,"in")??"0"),B=Number(V(A,"out")??String(k-a)),N=d(Z(A,"file"),"audio"),z=wi(A,r,Math.max(0,D),k-a);G.push({id:A.attrs.id||`a-${R}-${G.length+1}`,name:V(A,"name")||N?.name||`Audio ${G.length+1}`,assetId:N?.id,sourcePath:N?.path,reelName:N?.reelName??Fe(N?.path||V(A,"name")||`a-${G.length+1}`),sourceIn:ce(Math.max(0,D),r),sourceOut:ce(Math.max(D+1,B),r),timelineIn:ce(a,r),timelineOut:ce(k,r),speed:z.speed,volumeDb:z.volumeDb,opacity:1,enabled:(V(A,"enabled")??"TRUE").toUpperCase()!=="FALSE",...z.keyframes?{keyframes:z.keyframes}:{},...z.audioFade?{audioFade:z.audioFade}:{}})}if(G.length>0){let A=G.some(D=>/bgm|music|beat|配乐/i.test(D.name)),a=G.some(D=>/voice|vo|narration|配音/i.test(D.name)),k=A?"bgm":a?"voiceover":"audio";u.push({id:`a${R+1}`,name:k==="bgm"?`A${R+1} BGM`:k==="voiceover"?`A${R+1} Voiceover`:`A${R+1} Audio`,kind:k,index:R,clips:G}),R++}}let U=Number(V(i,"duration")??0);if(!Number.isSafeInteger(U))throw new Error("Unsafe time value in FCP7 sequence duration.");Ge(u,ce(U,r));for(let P of me(i,"marker")){let E=V(P,"name")||`Marker ${v.length+1}`,G=V(P,"comment")??"",A=Number(V(P,"in")??"0"),a=Number(V(P,"out")??"-1");v.push({id:`m-${v.length+1}`,name:E,note:G,time:ce(Math.max(0,A),r),...a>A?{duration:ce(a-A,r)}:{},color:Rr(Z(P,"color"),E),origin:E.startsWith("[CutBridge]")?"cutbridge-downgrade":"user"})}return{schemaVersion:"1.0",id:i.attrs.id||`xmeml-${Date.now()}`,name:t?.name||V(i,"name")||"Premiere Sequence",sourceFormat:"xmeml",startTimecode:g,importWarnings:_,fps:r,width:m,height:c,audioSampleRate:48e3,assets:T,tracks:u,markers:v}}function Fi(e){let t=e.fps,n=pe(Pe(e),t),i=new Set,r=new Map,o=1;function s(m,c){let T=m.assetId||m.sourcePath||m.name,h=r.get(T);if(h||(h=`file-${o++}`,r.set(T,h)),i.has(h))return C("file",{id:h});i.add(h);let u=e.assets.find(w=>w.id===m.assetId),v=m.sourcePath||u?.path||`/${m.name.replace(/\s+/g,"_")}.${c?"wav":"mp4"}`,_=Math.max(pe(m.sourceOut,t),u?pe(u.duration,t):0,30),L=[];c||L.push(C("video",{},[C("samplecharacteristics",{},[dt(t),C("width",{},String(u?.width??e.width)),C("height",{},String(u?.height??e.height))])])),L.push(C("audio",{},[C("samplecharacteristics",{},[C("depth",{},"16"),C("samplerate",{},String(e.audioSampleRate??48e3))]),C("channelcount",{},"2")]));let d=m.reelName||u?.reelName||Fe(v||m.name,o);return C("file",{id:h},[C("name",{},u?.name||m.name),C("pathurl",{},Cr(v)),dt(t),C("duration",{},String(_)),C("timecode",{},[dt(t),C("string",{},t.dropFrame?"00:00:00;00":"00:00:00:00"),C("frame",{},"0"),C("displayformat",{},t.dropFrame?"DF":"NDF"),C("reel",{},[C("name",{},d)])]),C("media",{},L)])}function l(m,c,T){let h=[],u=m.keyframes;m.speed&&Math.abs(m.speed-1)>.001&&h.push(C("filter",{},[C("effect",{},[C("name",{},"Time Remap"),C("effectid",{},"timeremap"),C("effectcategory",{},"motion"),C("effecttype",{},"motion"),C("parameter",{},[C("parameterid",{},"speed"),C("name",{},"Speed"),C("value",{},String(Math.round(m.speed*1e4)/100))])])]));let v=!!u?.opacity?.length;if(!c&&(m.opacity<.999||v)){let w=(u?.opacity??[]).map(b=>C("keyframe",{},[C("when",{},String(T+pe(b.offset,t))),C("value",{},String(Math.round(b.value*1e4)/100))]));h.push(C("filter",{},[C("effect",{},[C("name",{},"Opacity"),C("effectid",{},"opacity"),C("effectcategory",{},"motion"),C("effecttype",{},"motion"),C("parameter",{},[C("parameterid",{},"opacity"),C("name",{},"opacity"),C("value",{},String(Math.round(m.opacity*1e4)/100)),...w])])]))}!c&&Le(m.crop)&&m.crop&&h.push(C("filter",{},[C("effect",{},[C("name",{},"Crop"),C("effectid",{},"crop"),C("effectcategory",{},"motion"),C("effecttype",{},"motion"),C("parameter",{},[C("parameterid",{},"left"),C("name",{},"Left"),C("value",{},String(Math.round(m.crop.left*1e4)/100))]),C("parameter",{},[C("parameterid",{},"right"),C("name",{},"Right"),C("value",{},String(Math.round(m.crop.right*1e4)/100))]),C("parameter",{},[C("parameterid",{},"top"),C("name",{},"Top"),C("value",{},String(Math.round(m.crop.top*1e4)/100))]),C("parameter",{},[C("parameterid",{},"bottom"),C("name",{},"Bottom"),C("value",{},String(Math.round(m.crop.bottom*1e4)/100))])])]));let _=!!(u?.positionX?.length||u?.positionY?.length||u?.scaleX?.length||u?.rotation?.length);if(!c&&(Tt(m.transform)&&m.transform||_)){let w=m.transform??{x:0,y:0,scaleX:1,scaleY:1,rotation:0},b=(u?.scaleX??[]).map(R=>C("keyframe",{},[C("when",{},String(T+pe(R.offset,t))),C("value",{},String(Math.round(R.value*1e4)/100))])),O=(u?.rotation??[]).map(R=>C("keyframe",{},[C("when",{},String(T+pe(R.offset,t))),C("value",{},String(R.value))])),$=At(u?.positionX??[],u?.positionY??[],w.x,w.y).map(R=>C("keyframe",{},[C("when",{},String(T+pe(R.offset,t))),C("value",{},[C("horiz",{},String(R.x)),C("vert",{},String(R.y))])]));h.push(C("filter",{},[C("effect",{},[C("name",{},"Basic Motion"),C("effectid",{},"basic"),C("effectcategory",{},"motion"),C("effecttype",{},"motion"),C("parameter",{},[C("parameterid",{},"scale"),C("name",{},"Scale"),C("value",{},String(Math.round(w.scaleX*1e4)/100)),...b]),C("parameter",{},[C("parameterid",{},"rotation"),C("name",{},"Rotation"),C("value",{},String(w.rotation)),...O]),C("parameter",{},[C("parameterid",{},"center"),C("name",{},"Center"),C("value",{},[C("horiz",{},String(w.x)),C("vert",{},String(w.y))]),...$])])]))}let L=!!u?.volumeDb?.length,d=Ke(m.audioFade);if(Math.abs(m.volumeDb)>.01||L||d){let w=u?.volumeDb?[...u.volumeDb]:[];if(w.length===0&&d&&m.audioFade){let O=ut(m),$=m.volumeDb;if(m.audioFade.fadeIn&&H(m.audioFade.fadeIn)>0&&(w.push({offset:re(t.num),value:-96}),w.push({offset:m.audioFade.fadeIn,value:$})),m.audioFade.fadeOut&&H(m.audioFade.fadeOut)>0){let R=te(O,m.audioFade.fadeOut);J(R,re(t.num))>=0&&(w.push({offset:R,value:$}),w.push({offset:O,value:-96}))}}let b=w.map(O=>C("keyframe",{},[C("when",{},String(T+pe(O.offset,t))),C("value",{},String(it(O.value)))]));h.push(C("filter",{},[C("effect",{},[C("name",{},"Audio Levels"),C("effectid",{},"audiolevels"),C("effectcategory",{},"audiolevels"),C("effecttype",{},"audiolevels"),C("parameter",{},[C("parameterid",{},"level"),C("name",{},"Level"),C("value",{},String(it(m.volumeDb))),...b])])]))}return h}let p=1,g=[],y=[];for(let m of e.tracks)if(m.kind==="video"||m.kind==="overlay"){let c=[];for(let T of m.clips){let h=pe(T.timelineIn,t),u=pe(T.timelineOut,t),v=pe(T.sourceIn,t),_=Math.max(v+1,pe(T.sourceOut,t));if(c.push(C("clipitem",{id:`clipitem-${p++}`},[C("name",{},T.name),C("enabled",{},T.enabled?"TRUE":"FALSE"),C("duration",{},String(Math.max(1,_-v))),dt(t),C("start",{},String(h)),C("end",{},String(u)),C("in",{},String(v)),C("out",{},String(_)),s(T,!1),...l(T,!1,v)])),T.transitionOut&&J(T.transitionOut.duration,re(t.num))>0){let L=Math.max(1,pe(T.transitionOut.duration,t)),d=T===m.clips.at(-1)&&!m.trailingGap?.value,w=T.transitionOut.inOffset?pe(T.transitionOut.inOffset,t):d?L:Math.floor(L/2),b=Math.max(0,u-w),O=b+L,$=T.transitionOut.type||"Cross Dissolve";c.push(C("transitionitem",{},[C("start",{},String(b)),C("end",{},String(O)),C("alignment",{},"center"),dt(t),C("effect",{},[C("name",{},$),C("effectid",{},$),C("effectcategory",{},"Dissolve"),C("effecttype",{},"transition"),C("mediatype",{},"video")])]))}}g.push(C("track",{},c))}else if(m.kind==="subtitle"){let c=m.clips.filter(T=>!!T.text?.trim()).map(T=>{let h=pe(T.timelineIn,t),u=pe(T.timelineOut,t),v=Math.max(1,u-h);return C("generatoritem",{id:`gen-${p++}`},[C("name",{},T.name),C("enabled",{},T.enabled?"TRUE":"FALSE"),C("duration",{},String(v)),dt(t),C("start",{},String(h)),C("end",{},String(u)),C("in",{},"0"),C("out",{},String(v)),C("effect",{},[C("name",{},"Text"),C("effectid",{},"Text"),C("effectcategory",{},"Text"),C("effecttype",{},"generator"),C("parameter",{},[C("parameterid",{},"str"),C("name",{},"Text"),C("value",{},T.text??"")])])])});c.length>0&&g.push(C("track",{},c))}else{let c=m.clips.map(T=>{let h=pe(T.timelineIn,t),u=pe(T.timelineOut,t),v=pe(T.sourceIn,t),_=Math.max(v+1,pe(T.sourceOut,t));return C("clipitem",{id:`clipitem-${p++}`},[C("name",{},T.name),C("enabled",{},T.enabled?"TRUE":"FALSE"),C("duration",{},String(Math.max(1,_-v))),dt(t),C("start",{},String(h)),C("end",{},String(u)),C("in",{},String(v)),C("out",{},String(_)),s(T,!0),C("sourcetrack",{},[C("mediatype",{},"audio"),C("trackindex",{},"1")]),...l(T,!0,v)])});y.push(C("track",{},c))}let F=e.markers.map(m=>{let c=pe(m.time,t),T=m.duration?c+Math.max(1,pe(m.duration,t)):-1,h=wr(m.color);return C("marker",{},[C("name",{},m.name),C("comment",{},m.note),C("in",{},String(c)),C("out",{},String(T)),C("color",{},[C("alpha",{},"255"),C("red",{},String(h.r)),C("green",{},String(h.g)),C("blue",{},String(h.b))])])}),I=[C("name",{},e.name),C("duration",{},String(n)),dt(t),C("timecode",{},[dt(t),C("string",{},e.startTimecode??(t.dropFrame?"00:00:00;00":"00:00:00:00")),C("frame",{},e.startTimecode?String(pe(ze(e.startTimecode,t),t)):"0"),C("displayformat",{},t.dropFrame?"DF":"NDF")]),C("media",{},[C("video",{},[C("format",{},[C("samplecharacteristics",{},[dt(t),C("width",{},String(e.width)),C("height",{},String(e.height)),C("pixelaspectratio",{},"square")])]),...g]),C("audio",{},[C("format",{},[C("samplecharacteristics",{},[C("depth",{},"16"),C("samplerate",{},String(e.audioSampleRate??48e3))])]),...y])]),...F],x=C("xmeml",{version:"4"},[C("sequence",{id:"sequence-1"},I)]);return Wt(x,{declaration:!0,doctype:"xmeml"})}function qt(e,t,n){let i;switch(t){case"capcut":i=Yn(e,{metaInfo:n?.metaInfo,name:n?.name,fallbackName:n?.fallbackName,filePath:n?.filePath});break;case"fcpxml":i=mi(e,{name:n?.name});break;case"xmeml":i=Ri(e,{name:n?.name});break;case"otio":i=vi(e,{name:n?.name});break;case"edl":i=Zn(e,{fps:n?.fps,name:n?.name});break;case"manifest":i=gi(e,{name:n?.name});break;case"srt":case"vtt":case"ass":i=Ti(e,t,{name:n?.name,fps:n?.fps});break}return i}function bt(e,t,n){switch(t){case"capcut":{let i=Jn(e);return{format:"capcut",content:`${JSON.stringify(i.draftContent,null,2)}
`,capcutBundle:i,defaultExtension:".json"}}case"fcpxml":return{format:"fcpxml",content:ui(e,{bundle:n?.bundle}),defaultExtension:".fcpxml"};case"xmeml":return{format:"xmeml",content:Fi(e),defaultExtension:".xml"};case"otio":return{format:"otio",content:xi(e),defaultExtension:".otio"};case"edl":return{format:"edl",content:Qn(e),defaultExtension:".edl"};case"manifest":return{format:"manifest",content:hi(e,{sourceTool:n?.sourceTool}),defaultExtension:".json"};case"srt":return{format:"srt",content:Si(e),defaultExtension:".srt"};case"vtt":return{format:"vtt",content:Mi(e),defaultExtension:".vtt"};case"ass":return{format:"ass",content:Ii(e),defaultExtension:".ass"}}}function Oi(e){return JSON.stringify(Object.entries(e.keyframes??{}).filter(([,t])=>t?.length).sort(([t],[n])=>t.localeCompare(n)).map(([t,n])=>[t,n.map(i=>[H(i.offset),i.value,i.interpolation??"linear"])]))}function $i(e){return JSON.stringify((e.speedPoints??[]).map(t=>[H(t.timelineOffset),H(t.sourceOffset)]))}function ft(e){return e==="subtitle"?"subtitle":e==="audio"||e==="voiceover"||e==="bgm"?"audio":"video"}function Ei(e){let t=e.sourcePath?Ue(e.sourcePath.replace(/\\/g,"/")).toLowerCase():"";return t||e.name.trim().toLowerCase()}function Bt(e){let t=e>=0?"+":"";return Math.abs(e)>=1e3?`${t}${(e/1e3).toFixed(2)}s`:`${t}${Math.round(e)}ms`}function Fr(e,t){if(ft(e.kind)!==ft(t.kind))return-1;let n=0;e.clip.id&&t.clip.id&&e.clip.id===t.clip.id&&(n+=100);let i=Ei(e.clip),r=Ei(t.clip);if(ft(e.kind)==="subtitle"){let l=(e.clip.text??"").trim().toLowerCase(),p=(t.clip.text??"").trim().toLowerCase();if(l&&l===p)n+=80;else if(l&&p){let y=new Set(l.split(/\s+/)),F=new Set(p.split(/\s+/)),I=0;for(let m of y)F.has(m)&&I++;let x=I/Math.max(1,y.size+F.size-I);n+=x*45}let g=Math.abs(H(e.clip.timelineIn)-H(t.clip.timelineIn));return g<1.5?n+=35-g*15:g<4&&(n+=10),n>=25?n:-1}if(i&&r&&i===r)n+=55;else if(e.clip.name.trim().toLowerCase()===t.clip.name.trim().toLowerCase())n+=45;else return-1;let o=Math.abs(H(e.clip.sourceIn)-H(t.clip.sourceIn)),s=Math.abs(H(e.clip.timelineIn)-H(t.clip.timelineIn));return n+=Math.max(0,25-o*4),n+=Math.max(0,20-s*2),e.kind===t.kind&&(n+=8),n}function Yt(e,t){let n=tt(e).map(h=>({trackName:h.track.name,kind:h.track.kind,clip:h.clip})),i=tt(t).map(h=>({trackName:h.track.name,kind:h.track.kind,clip:h.clip})),r=[];for(let h=0;h<n.length;h++)for(let u=0;u<i.length;u++){let v=Fr(n[h],i[u]);v>0&&r.push({oi:h,ni:u,score:v})}r.sort((h,u)=>u.score-h.score);let o=new Map,s=new Map;for(let h of r)o.has(h.oi)||s.has(h.ni)||(o.set(h.oi,h.ni),s.set(h.ni,h.oi));let l=new Map,p=new Map,g=[],y=0,F=45;for(let[h,u]of o.entries()){let v=n[h],_=i[u],L=[],d=je(_.clip.timelineIn)-je(v.clip.timelineIn),w=je(_.clip.timelineOut)-je(v.clip.timelineOut),b=je(_.clip.sourceIn)-je(v.clip.sourceIn),O=je(_.clip.sourceOut)-je(v.clip.sourceOut),$=je(v.clip.timelineOut)-je(v.clip.timelineIn),R=je(_.clip.timelineOut)-je(_.clip.timelineIn),U=R-$;if(Math.abs(d)>F&&L.push({field:"timeline_in",before:oe(v.clip.timelineIn,e.fps),after:oe(_.clip.timelineIn,t.fps),deltaMs:Math.round(d),summary:`timeline in ${Bt(d)}`}),Math.abs(w)>F&&L.push({field:"timeline_out",before:oe(v.clip.timelineOut,e.fps),after:oe(_.clip.timelineOut,t.fps),deltaMs:Math.round(w),summary:`timeline out ${Bt(w)}`}),Math.abs(U)>F&&L.push({field:"duration",before:`${($/1e3).toFixed(2)}s`,after:`${(R/1e3).toFixed(2)}s`,deltaMs:Math.round(U),summary:`duration ${Bt(U)}`}),ft(v.kind)!=="subtitle"&&Math.abs(b)>F&&L.push({field:"source_in",before:oe(v.clip.sourceIn,e.fps),after:oe(_.clip.sourceIn,t.fps),deltaMs:Math.round(b),summary:`source trim in ${Bt(b)}`}),ft(v.kind)!=="subtitle"&&Math.abs(O)>F&&L.push({field:"source_out",before:oe(v.clip.sourceOut,e.fps),after:oe(_.clip.sourceOut,t.fps),deltaMs:Math.round(O),summary:`source trim out ${Bt(O)}`}),Math.abs(v.clip.speed-_.clip.speed)>.01&&L.push({field:"speed",before:`${v.clip.speed}x`,after:`${_.clip.speed}x`,summary:`speed ${v.clip.speed}x \u2192 ${_.clip.speed}x`}),v.kind!==_.kind&&L.push({field:"track",before:`${v.trackName} (${v.kind})`,after:`${_.trackName} (${_.kind})`,summary:`track ${v.trackName} \u2192 ${_.trackName}`}),Math.abs(v.clip.volumeDb-_.clip.volumeDb)>.5&&L.push({field:"volume_db",before:`${v.clip.volumeDb}dB`,after:`${_.clip.volumeDb}dB`,summary:`volume ${v.clip.volumeDb}dB \u2192 ${_.clip.volumeDb}dB`}),Math.abs(v.clip.opacity-_.clip.opacity)>.02&&L.push({field:"opacity",before:`${Math.round(v.clip.opacity*100)}%`,after:`${Math.round(_.clip.opacity*100)}%`,summary:`opacity ${Math.round(v.clip.opacity*100)}% \u2192 ${Math.round(_.clip.opacity*100)}%`}),v.clip.enabled!==_.clip.enabled&&L.push({field:"enabled",before:v.clip.enabled,after:_.clip.enabled,summary:_.clip.enabled?"re-enabled clip":"muted/disabled clip"}),Le(v.clip.crop)||Le(_.clip.crop)){let a=JSON.stringify(v.clip.crop??{left:0,right:0,top:0,bottom:0}),k=JSON.stringify(_.clip.crop??{left:0,right:0,top:0,bottom:0});a!==k&&L.push({field:"crop",before:a,after:k,summary:"crop adjusted"})}let P=Oi(v.clip),E=Oi(_.clip);if(P!==E){let a=ln(v.clip.keyframes),k=ln(_.clip.keyframes);L.push({field:"keyframes",before:P,after:E,summary:a===k?"keyframe timing, value or interpolation changed":`keyframes ${a} \u2192 ${k}`})}let G=$i(v.clip),A=$i(_.clip);if(G!==A&&L.push({field:"speed_points",before:G,after:A,summary:"speed curve changed"}),Ke(v.clip.audioFade)||Ke(_.clip.audioFade)){let a=v.clip.audioFade?.fadeIn?H(v.clip.audioFade.fadeIn):0,k=_.clip.audioFade?.fadeIn?H(_.clip.audioFade.fadeIn):0,D=v.clip.audioFade?.fadeOut?H(v.clip.audioFade.fadeOut):0,B=_.clip.audioFade?.fadeOut?H(_.clip.audioFade.fadeOut):0;(Math.abs(a-k)>.05||Math.abs(D-B)>.05)&&L.push({field:"audio_fade",before:`${a.toFixed(2)}s/${D.toFixed(2)}s`,after:`${k.toFixed(2)}s/${B.toFixed(2)}s`,summary:`audio fade ${a.toFixed(1)}s/${D.toFixed(1)}s \u2192 ${k.toFixed(1)}s/${B.toFixed(1)}s`})}ft(v.kind)==="subtitle"&&(v.clip.text??"").trim()!==(_.clip.text??"").trim()&&L.push({field:"text",before:(v.clip.text??"").trim(),after:(_.clip.text??"").trim(),summary:"caption edited"}),L.length===0?(y++,l.set(v.clip.id,"unchanged"),p.set(_.clip.id,"unchanged")):(l.set(v.clip.id,"modified"),p.set(_.clip.id,"modified"),g.push({kind:"modified",domain:ft(v.kind),clipName:_.clip.name||v.clip.name,trackBefore:v.trackName,trackAfter:_.trackName,trackKindBefore:v.kind,trackKindAfter:_.kind,timelineInBeforeSec:Math.round(H(v.clip.timelineIn)*1e3)/1e3,timelineOutBeforeSec:Math.round(H(v.clip.timelineOut)*1e3)/1e3,timelineInAfterSec:Math.round(H(_.clip.timelineIn)*1e3)/1e3,timelineOutAfterSec:Math.round(H(_.clip.timelineOut)*1e3)/1e3,timecodeBefore:oe(v.clip.timelineIn,e.fps),timecodeAfter:oe(_.clip.timelineIn,t.fps),...v.clip.text!==void 0?{textBefore:v.clip.text}:{},..._.clip.text!==void 0?{textAfter:_.clip.text}:{},deltas:L}))}for(let h=0;h<n.length;h++){if(o.has(h))continue;let u=n[h];l.set(u.clip.id,"removed"),g.push({kind:"removed",domain:ft(u.kind),clipName:u.clip.name,trackBefore:u.trackName,trackKindBefore:u.kind,timelineInBeforeSec:Math.round(H(u.clip.timelineIn)*1e3)/1e3,timelineOutBeforeSec:Math.round(H(u.clip.timelineOut)*1e3)/1e3,timecodeBefore:oe(u.clip.timelineIn,e.fps),...u.clip.text!==void 0?{textBefore:u.clip.text}:{},deltas:[]})}for(let h=0;h<i.length;h++){if(s.has(h))continue;let u=i[h];p.set(u.clip.id,"added"),g.push({kind:"added",domain:ft(u.kind),clipName:u.clip.name,trackAfter:u.trackName,trackKindAfter:u.kind,timelineInAfterSec:Math.round(H(u.clip.timelineIn)*1e3)/1e3,timelineOutAfterSec:Math.round(H(u.clip.timelineOut)*1e3)/1e3,timecodeAfter:oe(u.clip.timelineIn,t.fps),...u.clip.text!==void 0?{textAfter:u.clip.text}:{},deltas:[]})}g.sort((h,u)=>{let v=h.timelineInAfterSec??h.timelineInBeforeSec??0,_=u.timelineInAfterSec??u.timelineInBeforeSec??0;return v-_});let I=new Map(e.markers.map(h=>[`${h.name}@${Math.round(H(h.time)*10)}`,h])),x=new Map(t.markers.map(h=>[`${h.name}@${Math.round(H(h.time)*10)}`,h])),m=[];for(let[h,u]of I)x.has(h)||m.push({kind:"removed",name:u.name,note:u.note,timeSec:Math.round(H(u.time)*1e3)/1e3,timecode:oe(u.time,e.fps),color:u.color});for(let[h,u]of x)I.has(h)||m.push({kind:"added",name:u.name,note:u.note,timeSec:Math.round(H(u.time)*1e3)/1e3,timecode:oe(u.time,t.fps),color:u.color});m.sort((h,u)=>h.timeSec-u.timeSec);let c=Math.round(H(Pe(e))*1e3)/1e3,T=Math.round(H(Pe(t))*1e3)/1e3;return{oldSummary:{name:e.name,format:e.sourceFormat,fps:Math.round(Ne(e.fps)*1e3)/1e3,resolution:`${e.width}x${e.height}`,durationSec:c,clipCount:n.length,trackCount:e.tracks.length},newSummary:{name:t.name,format:t.sourceFormat,fps:Math.round(Ne(t.fps)*1e3)/1e3,resolution:`${t.width}x${t.height}`,durationSec:T,clipCount:i.length,trackCount:t.tracks.length},durationDeltaSec:Math.round((T-c)*1e3)/1e3,stats:{added:g.filter(h=>h.kind==="added").length,removed:g.filter(h=>h.kind==="removed").length,modified:g.filter(h=>h.kind==="modified").length,unchanged:y,subtitleChanges:g.filter(h=>h.domain==="subtitle").length,markerChanges:m.length},changes:g,markerChanges:m,tracksBefore:e.tracks.map(h=>({name:h.name,kind:h.kind,clips:h.clips.map(u=>({id:u.id,name:u.name,startSec:Math.round(H(u.timelineIn)*1e3)/1e3,endSec:Math.round(H(u.timelineOut)*1e3)/1e3,speed:u.speed,...u.text?{text:u.text}:{},status:l.get(u.id)??"unchanged"}))})),tracksAfter:t.tracks.map(h=>({name:h.name,kind:h.kind,clips:h.clips.map(u=>({id:u.id,name:u.name,startSec:Math.round(H(u.timelineIn)*1e3)/1e3,endSec:Math.round(H(u.timelineOut)*1e3)/1e3,speed:u.speed,...u.text?{text:u.text}:{},status:p.get(u.id)??"unchanged"}))}))}}function Jt(){return!1}function kt(e,t){if(Object.is(e,t))return!0;if(typeof e!=typeof t||e===null||t===null||typeof e!="object"||Array.isArray(e)!==Array.isArray(t))return!1;if(Array.isArray(e)){if(e.length!==t.length)return!1;for(let r=0;r<e.length;r++)if(!kt(e[r],t[r]))return!1;return!0}if(e instanceof Date&&t instanceof Date)return Object.is(e.getTime(),t.getTime());if(e instanceof RegExp&&t instanceof RegExp)return e.source===t.source&&e.flags===t.flags;let n=Object.keys(e),i=Object.keys(t);if(n.length!==i.length)return!1;for(let r of n)if(!Object.prototype.hasOwnProperty.call(t,r)||!kt(e[r],t[r]))return!1;return!0}function Ai(e){return e==="voiceover"||e==="bgm"?"audio":e}function vt(e,t,n=1e-6){return Math.abs(e-t)<=n}function rt(e,t){return e&&t?vt(H(e),H(t)):e===t}function Or(e,t){return!!t&&e.type===t.type&&rt(e.duration,t.duration)&&(!e.inOffset||rt(e.inOffset,t.inOffset))&&(!e.outOffset||rt(e.outOffset,t.outOffset))}function Zt(e){return JSON.stringify([e.name,Math.round(H(e.time)*1e6)])}function Ni(e,t,n,i){let r=n.filter(g=>g.level==="green").length,o=n.filter(g=>g.level==="yellow").length,s=n.filter(g=>g.level==="red").length,l=new Map;for(let g of n){let y=g.level==="red"?22:g.level==="yellow"?8:0;l.set(g.category,Math.max(l.get(g.category)??0,y))}let p=Math.max(0,100-[...l.values()].reduce((g,y)=>g+y,0));return{sourceFormat:e,targetFormat:t,score:p,grade:s?"red":o?"yellow":"green",summary:{green:r,yellow:o,red:s,downgradedMarkersCount:i.length},items:n,generatedMarkers:i}}function xt(e,t,n={}){let i=[],r=[],o=["srt","vtt","ass"].includes(t),s=t==="manifest"||t==="otio",l=new Set(e.markers.map(Zt)),p=new Map;function g(d,w){p.set(d,{feature:w,count:(p.get(d)?.count??0)+1})}function y(d,w,b,O,$="yellow",R){i.push({category:d,feature:w,message:b,level:$,count:1,action:R,...O?{clipIds:[O.id],timecode:oe(O.timelineIn,e.fps)}:{}})}function F(d,w,b,O,$="yellow"){if(o||n.injectDowngradeMarkers===!1)return;let R={id:d,name:w,note:b,time:O,color:$,origin:"cutbridge-downgrade"},U=Zt(R);l.has(U)||(r.push(R),l.add(U))}for(let d of e.importWarnings??[])d.preservedIn!==t&&i.push({level:d.severity??"yellow",category:d.category,feature:d.feature,message:d.message,count:1,...d.clipId?{clipIds:[d.clipId]}:{}});for(let d of e.assets)(!d.path?.trim()||d.missing||n.checkMediaExists&&Jt(d.path,n.mediaRoot))&&y("media","Unlinked / missing media",d.path||d.name,void 0,"red","Relink the source media before delivery.");let I;try{I=qt(n.serialized??bt(e,t).content,t,{fps:e.fps})}catch(d){return y("cuts","Target read-back failed",d instanceof Error?d.message:String(d),void 0,"red"),Ni(e.sourceFormat,t,i,r)}t==="otio"&&I.tracks.length>e.tracks.length&&y("tracks","Overlapping edits split across tracks","OTIO needs parallel tracks for simultaneous clips. Check layer order and caption placement.");function x(d,w,b){let O=[...w];for(let $ of d){let R=O.findIndex(E=>Zt($)===Zt(E)),U=R<0?void 0:O.splice(R,1)[0],P=U?[...$.note!==U.note?["note"]:[],...$.color!==U.color?["color"]:[],...$.duration&&!rt($.duration,U.duration)?["duration"]:[]]:["missing or moved"];P.length?y("markers",b?"Clip marker changed":"Timeline marker changed",`"${$.name}" (${$.id}) at ${oe($.time,e.fps)}: ${P.join(", ")}.`,b):g("markers","Markers")}for(let $ of O)y("markers","Unexpected marker",`Extra marker "${$.name}" at ${oe($.time,e.fps)}.`,b)}x(e.markers,I.markers);for(let d of e.tracks){if(!d.markers?.length)continue;let w=I.tracks.find(b=>b.id===d.id)??I.tracks.find(b=>b.kind===d.kind&&b.index===d.index);x(d.markers,w?.markers??[])}e.startTimecode&&!/^00:00:00[:;]00$/.test(e.startTimecode)&&e.startTimecode!==I.startTimecode&&y("cuts","Sequence start timecode changed",`${e.startTimecode} \u2192 ${I.startTimecode??"unset"}.`);let m=new Map(e.assets.map(d=>[d.id,d])),c=new Map(I.assets.map(d=>[d.id,d])),T=tt(I),h=new Set,u=new Map(T.map(d=>[d.clip.id,d])),v=new Map,_=new Map,L=d=>H(d.timelineIn).toFixed(6);for(let d of T){let w=L(d.clip),b=d.clip.sourcePath||d.clip.text||d.clip.name;v.has(w)||v.set(w,[]),_.has(b)||_.set(b,[]),v.get(w).push(d),_.get(b).push(d)}for(let{track:d,clip:w}of tt(e)){let b=Ai(d.kind);n.checkMediaExists&&e.sourceFormat==="manifest"&&b==="video"&&!w.assetId&&!w.sourcePath&&y("media","Unlinked / missing media",w.name,w,"red","Set source_uri before delivery.");let O=N=>!h.has(N.clip)&&Ai(N.track.kind)===b,$=u.get(w.id),R=v.get(L(w))??[],U=_.get(w.sourcePath||w.text||w.name)??[],P=$&&O($)?$:R.find(N=>O(N)&&N.clip.sourcePath===w.sourcePath&&N.clip.text===w.text)??U.find(O)??R.find(O),E=P?.clip;E&&h.add(E);let G=m.get(w.assetId??"")?.mediaType==="image"||w.metadata?.media_kind==="image",A=b==="subtitle"?"subtitles":b==="audio"?"audio":b==="overlay"?"tracks":"cuts",a=`"${w.name}" (${w.id})`,k=!E||!rt(w.timelineIn,E.timelineIn)||!rt(w.timelineOut,E.timelineOut);G&&(k||c.get(E?.assetId??"")?.mediaType!=="image"&&E?.metadata?.media_kind!=="image"||w.sourcePath!==E?.sourcePath?y("stills","Still image missing or degraded",`${a} no longer has its original image, media type or duration.`,w,!E&&!o&&b==="video"?"red":"yellow"):g("stills","Still images")),E&&b==="overlay"&&t==="edl"&&(y("tracks","Overlay tracks flattened in strict CMX 3600 EDL readers",a+" needs the CutBridge lane comment to recover its layer.",w),F("cb-overlay-"+w.id,"[CutBridge] Check overlay in EDL: "+w.name,"Confirm the overlay on "+d.name+" after import.",w.timelineIn,"orange")),E?(k?y(A,"Clip timing changed",`${a} ${H(w.timelineIn)}\u2013${H(w.timelineOut)}s became ${H(E.timelineIn)}\u2013${H(E.timelineOut)}s.`,w):g(A,"Clip intervals"),w.text&&w.text!==E.text&&y("subtitles","Caption changed",`${a} lost or changed its text.`,w),(!!d.muted!=!!P?.track.muted||w.enabled!==E.enabled)&&y("tracks","Mute or visibility changed",a,w),w.sourcePath&&w.sourcePath!==E.sourcePath&&y("media","Source reference changed",`${a} ${w.sourcePath} \u2192 ${E.sourcePath||"unlinked"}.`,w,E.sourcePath?"yellow":"red"),t==="otio"&&w.metadata?.otioMediaReferences&&(!kt(w.metadata.otioMediaReferences,E.metadata?.otioMediaReferences)||w.metadata.activeMediaReferenceKey!==E.metadata?.activeMediaReferenceKey)&&y("media","OTIO media references changed",`${a} active key or reference payload changed.`,w),b!=="subtitle"&&!G&&(!rt(w.sourceIn,E.sourceIn)||!rt(w.sourceOut,E.sourceOut))&&y("cuts","Source range changed",`${a} source ${H(w.sourceIn)}\u2013${H(w.sourceOut)}s became ${H(E.sourceIn)}\u2013${H(E.sourceOut)}s.`,w)):(y(A,t==="edl"&&b==="overlay"?"Overlay tracks flattened in CMX 3600 EDL":t==="edl"&&b==="subtitle"?"Subtitles require sidecar SRT in EDL":"Clip omitted",`${a} on ${d.name} is absent from ${t}.`,w,!o&&t!=="edl"&&(b==="video"||b==="audio")?"red":"yellow"),b==="overlay"&&t==="edl"&&F(`cb-overlay-${w.id}`,`[CutBridge] Overlay clip omitted in EDL: ${w.name}`,`Rebuild the overlay on ${d.name}.`,w.timelineIn,"orange")),(!E&&w.speed!==1||E&&!vt(w.speed,E.speed))&&y("speed","Playback speed changed",`${a} ${w.speed}\xD7 \u2192 ${E?E.speed+"\xD7":"omitted"}.`,w),w.speedPoints?.length&&!kt(w.speedPoints,E?.speedPoints)&&y("speed","Speed curve changed",`${a} lost or changed its ${w.speedPoints.length} speed points.`,w);for(let N of["transitionIn","transitionOut"]){let z=w[N];if(z)if(Or(z,E?.[N]))g("transitions","Transition type and duration");else{let X=z.inOffset&&z.outOffset?`, offsets ${H(z.inOffset)}/${H(z.outOffset)}s`:"";y("transitions","Transition missing or changed",`${a} ${N} "${z.type}" (${H(z.duration)}s${X}).`,w)}}let D=[...E?.effects??[]];for(let N of w.effects??[]){let z=D.findIndex(S=>S.id===N.id&&S.name===N.name&&S.category===N.category&&S.sourceFormat===N.sourceFormat&&S.capcutBucket===N.capcutBucket&&kt(S.capcutPlacement,N.capcutPlacement)&&kt(S.params,N.params));z>=0&&D.splice(z,1);let X=s&&e.sourceFormat!==t;if(z<0||X){let S=`${a} used ${N.category} "${N.name}" (${N.id}).`;y("effects",z<0?"Effect missing or changed":"Effect stored as metadata",`${S} ${z<0?"Original effect was not recovered.":"The target editor may ignore it."}`,w,"yellow","Reapply the effect or render it into the source."),(t!=="manifest"||z<0)&&F(`cb-fx-${N.id}-${w.id}`,`[CutBridge] Downgraded ${N.sourceFormat} ${N.category}: ${N.name}`,`${S} Re-apply a native equivalent in ${t}.`,w.timelineIn)}else g("effects","Effect references and parameters")}for(let N of D)y("effects","Unexpected effect",`${a} now has ${N.name} (${N.id}).`,w);let B=s&&e.sourceFormat!==t;if(ct(w.keyframes))for(let N of Object.keys(w.keyframes)){let z=w.keyframes[N]??[],X=E?.keyframes?.[N]??[],S=[];for(let f=0;f<Math.max(z.length,X.length);f++){let M=z[f],j=X[f];if(!M||!j||!rt(M.offset,j.offset)||!vt(M.value,j.value,1e-5)||(M.interpolation??"linear")!==(j.interpolation??"linear")){let W=Y=>Y?`${H(Y.offset)}s=${Y.value} ${Y.interpolation??"linear"}`:"absent";S.push(`#${f+1} ${W(M)} \u2192 ${W(j)}`)}}S.length||B?y("keyframes","Keyframes & audio fade audit",`${a} ${N}: ${S.length?S.join(", "):"keyframes held only in metadata.cutbridge"}.`,w):g("keyframes","Keyframes & audio fades")}if(Ke(w.audioFade)&&(B||!rt(w.audioFade?.fadeIn,E?.audioFade?.fadeIn)||!rt(w.audioFade?.fadeOut,E?.audioFade?.fadeOut))&&y("audio","Keyframes & audio fade audit",`${a} fades changed or are metadata only.`,w),w.volumeDb&&(B||!E||!vt(w.volumeDb,E.volumeDb,.01))&&y("audio","Audio level changed or stored as metadata",`${a} gain ${w.volumeDb} dB.`,w),Tt(w.transform)||Le(w.crop)||w.opacity!==1){let N=!E||!vt(w.opacity,E.opacity)||["x","y","scaleX","scaleY","rotation","flipH","flipV"].some(z=>{let X=z==="scaleX"||z==="scaleY"?1:0;return!vt(Number(w.transform?.[z]??X),Number(E.transform?.[z]??X))})||["left","right","top","bottom"].some(z=>!vt(w.crop?.[z]??0,E.crop?.[z]??0));N||B?(y("transforms","Transform, opacity or crop changed or stored as metadata",a,w),N&&t==="edl"&&F(`cb-transform-${w.id}`,`[CutBridge] Downgraded transform on ${w.name}`,`Rebuild the transform on ${a}.`,w.timelineIn)):g("transforms","Transforms, opacity and crop")}x(w.markers??[],E?.markers??[],w)}for(let[d,{feature:w,count:b}]of p)i.some(O=>O.category===d)||i.push({level:"green",category:d,feature:w,count:b,message:`${b} matched on CutBridge read-back.`});return Ni(e.sourceFormat,t,i,r)}function ke(e){return Math.round(e*1e3)/1e3}function _t(e,t){let n=t?.maxSubtitleCps??25,i=t?.minSubtitleDurationSec??.6,r=t?.maxFlashGapFrames??3,o=!!t?.checkMediaExists,s=Ne(e.fps),l=1/Math.max(1,s),p=[],g=new Map(e.assets.map(c=>[c.id,c])),y=new Set;for(let c of e.assets){let T=!c.path||!c.path.trim(),h=!!c.missing,u=o&&!T&&Jt(c.path,t?.mediaRoot);if(T||h||u){let v=c.path||c.id;y.has(v)||(y.add(v),p.push({ruleId:"offline-media",severity:u||T?"error":"warning",message:T?`Media asset "${c.name}" has an empty source path.`:`Offline media path not found on disk: "${c.path}" (${c.name}).`,suggestion:"Run `cutbridge convert <input> --relink <media-dir>` to relink offline files by filename.",details:{assetId:c.id,path:c.path}}))}if(c.fps){let v=Ne(c.fps);Math.abs(v-s)>.05&&p.push({ruleId:"mixed-framerate",severity:"warning",message:`Asset "${c.name}" is ${ke(v)} fps inside a ${ke(s)} fps timeline.`,suggestion:`Run \`cutbridge transform <input> --fps ${ke(s)}\` or conform footage before color/delivery.`,details:{assetId:c.id,assetFps:ke(v),timelineFps:ke(s)}})}}for(let c of e.tracks){if((c.kind==="video"&&c.index===0||(c.kind==="audio"||c.kind==="voiceover")&&c.index===0)&&c.clips.length>0){let u=c.clips.every(v=>!v.enabled);(c.muted||u)&&p.push({ruleId:"muted-master-track",severity:"warning",trackId:c.id,trackName:c.name,timeSec:0,timecode:oe(c.clips[0].timelineIn,e.fps),message:c.muted?`Master track "${c.name}" is muted.`:`All ${c.clips.length} clip(s) on master track "${c.name}" are disabled.`,suggestion:"Unmute or re-enable master track before final export."})}let h=[...c.clips].sort((u,v)=>J(u.timelineIn,v.timelineIn));for(let u=0;u<h.length;u++){let v=h[u],_=H(v.timelineIn),L=H(v.timelineOut),d=L-_,w=oe(v.timelineIn,e.fps);if(o&&e.sourceFormat==="manifest"&&c.kind==="video"&&!v.assetId&&!v.sourcePath&&p.push({ruleId:"offline-media",severity:"error",clipId:v.id,timecode:w,message:`Shot "${v.name}" has no source_uri.`,suggestion:"Link the shot to its source file."}),u>0){let b=h[u-1],O=H(b.timelineOut),$=_-O;if($<-.001){let R=Math.round(Math.abs($)*1e3);p.push({ruleId:"clip-overlap",severity:"error",trackId:c.id,trackName:c.name,clipId:v.id,clipName:v.name,timeSec:ke(_),endSec:ke(O),timecode:w,message:`Clip "${v.name}" overlaps previous clip "${b.name}" by ${R}ms on ${c.name}.`,suggestion:"Trim outgoing or incoming edit point to eliminate same-track overlap.",details:{prevClipId:b.id,overlapMs:R}})}else if(c.kind==="video"&&$>5e-4){let R=$*s,U=Math.max(1,Math.round(R));U>=1&&U<=r&&R<=r+.25&&p.push({ruleId:"flash-gap",severity:"warning",trackId:c.id,trackName:c.name,clipId:v.id,clipName:v.name,timeSec:ke(O),endSec:ke(_),timecode:oe(b.timelineOut,e.fps),message:`${U}-frame flash gap (${Math.round($*1e3)}ms black frame) between "${b.name}" and "${v.name}" on ${c.name}.`,suggestion:"Run `cutbridge transform <input> --ripple-gaps` to close accidental flash gaps.",details:{gapFrames:U,gapMs:Math.round($*1e3),prevClipId:b.id}})}}if(c.kind!=="subtitle"){let b=H(v.sourceIn),O=H(v.sourceOut),$=v.assetId?g.get(v.assetId):void 0;if(b<-5e-4||O<=b)p.push({ruleId:"source-out-of-bounds",severity:"error",trackId:c.id,trackName:c.name,clipId:v.id,clipName:v.name,timeSec:ke(_),endSec:ke(L),timecode:w,message:`Clip "${v.name}" has invalid source trim range (${ke(b)}s \u2192 ${ke(O)}s).`,suggestion:"Ensure sourceIn >= 0 and sourceOut > sourceIn.",details:{sourceInSec:ke(b),sourceOutSec:ke(O)}});else if($){let R=H($.duration);R>0&&O>R+l*1.1&&p.push({ruleId:"source-out-of-bounds",severity:"error",trackId:c.id,trackName:c.name,clipId:v.id,clipName:v.name,timeSec:ke(_),endSec:ke(L),timecode:w,message:`Clip "${v.name}" trims past media end (${ke(O)}s > asset duration ${ke(R)}s).`,suggestion:"Shorten clip out-point or relink full-length master media.",details:{sourceOutSec:ke(O),assetDurationSec:ke(R)}})}if(c.kind==="video"||c.kind==="overlay"){let R=_*s,U=L*s,P=Math.abs(R-Math.round(R)),E=Math.abs(U-Math.round(U));(P>.15||E>.15)&&p.push({ruleId:"mixed-framerate",severity:"warning",trackId:c.id,trackName:c.name,clipId:v.id,clipName:v.name,timeSec:ke(_),endSec:ke(L),timecode:w,message:`Clip "${v.name}" edit points fall off the ${ke(s)} fps frame grid (fractional frame drift: ${ke(Math.max(P,E))}f).`,suggestion:`Run \`cutbridge transform <input> --fps ${ke(s)}\` to snap edits cleanly to the frame grid.`,details:{frameDrift:ke(Math.max(P,E)),clipFrames:pe(te(v.timelineOut,v.timelineIn),e.fps)}})}}if(c.kind==="subtitle"&&v.text){let b=v.text.replace(/\s+/g," ").trim();if(d<i&&p.push({ruleId:"subtitle-flash-caption",severity:"warning",trackId:c.id,trackName:c.name,clipId:v.id,clipName:v.name,timeSec:ke(_),endSec:ke(L),timecode:w,message:`Flash caption (${ke(d)}s < ${i}s min): "${b.slice(0,48)}"`,suggestion:`Extend subtitle duration to at least ${i}s or merge with an adjacent cue.`,details:{durationSec:ke(d),minSubtitleDurationSec:i}}),d>0){let O=Array.from(b).length,$=O/d;$>n&&p.push({ruleId:"subtitle-high-cps",severity:"warning",trackId:c.id,trackName:c.name,clipId:v.id,clipName:v.name,timeSec:ke(_),endSec:ke(L),timecode:w,message:`Subtitle reading speed too fast (${$.toFixed(1)} chars/sec > ${n} CPS limit): "${b.slice(0,48)}"`,suggestion:"Split caption into two cues, shorten wording, or extend end time.",details:{cps:ke($),charCount:O,durationSec:ke(d),maxSubtitleCps:n}})}}}}let F=c=>c==="error"?0:c==="warning"?1:2;p.sort((c,T)=>{let h=F(c.severity)-F(T.severity);return h!==0?h:(c.timeSec??0)-(T.timeSec??0)});let I=p.filter(c=>c.severity==="error").length,x=p.filter(c=>c.severity==="warning").length,m=p.filter(c=>c.severity==="info").length;return{timelineName:e.name,sourceFormat:e.sourceFormat,fps:ke(s),passed:I===0,errorCount:I,warningCount:x,infoCount:m,issueCount:p.length,issues:p}}function xn(e,t,n,i,r){if(t<0||i<0||r<2||t+r>e.length||i+r>n.length)return-1;let o=0,s=0,l=0,p=0,g=0;for(let F=0;F<r;F++){let I=e[t+F],x=n[i+F];o+=I,s+=x,l+=I*I,p+=x*x,g+=I*x}let y=Math.sqrt(Math.max(0,l-o*o/r)*Math.max(0,p-s*s/r));return y>0?Math.min(1,(g-o*s/r)/y):-1}function Qt(e,t,n){let i=0,r=0;for(let s=t;s<t+n;s++){let l=e[s];i+=l,r+=l*l}let o=e instanceof Int16Array?16:16/32768;return!(r-i*i/n>=n*o*o)}function vn(e,t,n=!1){let i=e.length;for(let r=1,o=0;r<i;r++){let s=i>>1;for(;o&s;s>>=1)o^=s;if(o^=s,r<o){let l=e[r],p=t[r];e[r]=e[o],t[r]=t[o],e[o]=l,t[o]=p}}for(let r=2;r<=i;r*=2){let o=(n?2:-2)*Math.PI/r,s=Math.cos(o),l=Math.sin(o);for(let p=0;p<i;p+=r){let g=1,y=0;for(let F=p;F<p+r/2;F++){let I=F+r/2,x=e[I]*g-t[I]*y,m=e[I]*y+t[I]*g;e[I]=e[F]-x,t[I]=t[F]-m,e[F]=e[F]+x,t[F]=t[F]+m;let c=g*s-y*l;y=g*l+y*s,g=c}}}}function _n(e,t,n,i,r,o,s){let l=new Map;if(t+n>e.length||n<8||Qt(e,t,n))return l;let p=1;for(;p<n+2*o;)p*=2;let g=new Float64Array(p),y=new Float64Array(p),F=0,I=0;for(let c=0;c<n;c++)F+=e[t+c]/n;for(let c=0;c<n;c++){let T=e[t+c]-F;g[c]=T,I+=T*T}vn(g,y);let x=new Float64Array(p),m=new Float64Array(p);for(let[c,T]of i){let h=Math.max(0,r-o),u=Math.min(T.length-n,r+o);if(u<h)continue;x.fill(0),m.fill(0),x.set(T.subarray(h,u+n)),vn(x,m);for(let O=0;O<p;O++){let $=g[O]*x[O]+y[O]*m[O];m[O]=g[O]*m[O]-y[O]*x[O],x[O]=$}vn(x,m,!0);let v=0,_=0,L=-1,d=0;for(let O=h;O<h+n;O++){let $=T[O];v+=$,_+=$*$}for(let O=h;O<=u;O++){if(O>h){let U=T[O-1],P=T[O+n-1];v+=P-U,_+=P*P-U*U}let $=Math.sqrt(I*Math.max(0,_-v*v/n)),R=$>0?Math.min(1,x[O-h]/(p*$)):-1;x[O-h]=R,R>L&&(L=R,d=O-h)}let w=-1,b=Math.max(1,Math.round(s/1e3));for(let O=0;O<=u-h;O++)Math.abs(O-d)>=b&&(w=Math.max(w,x[O]));l.set(c,{score:L,lag:r-h-d,runnerUp:w})}return l}var tn=.5,In=.1,en=e=>Math.round(e*1e4)/1e4,wt=e=>Number.isSafeInteger(e)&&e>=0;function Tn(e){return Array.isArray(e)&&e.length===2&&e.every(wt)&&e[0]<e[1]}function $r(e){let t=e.sampleRate;if(e.version!==1||!wt(t)||t<8e3||t>192e3||!Array.isArray(e.cuts)||!e.cuts.length||e.cuts.length>1e5)throw new Error("Expected a version 1 plan with a sample rate and at least one cut.");let n=e.toleranceSamples??Math.round(t*.02),i=e.searchSamples??Math.round(t*.12);if(!wt(n)||!wt(i)||n>i||i<1||i>t)throw new Error("Use a search range of up to one second that covers the tolerance.");if(e.dropFrame!==void 0&&typeof e.dropFrame!="boolean")throw new Error("Expected a boolean dropFrame setting.");if(e.startTimecode!==void 0&&(typeof e.startTimecode!="string"||!/^\d\d:\d\d:\d\d[:;]\d\d$/.test(e.startTimecode)))throw new Error("Expected a start timecode in HH:MM:SS:FF format.");if(e.videoFps&&(!Array.isArray(e.videoFps)||e.videoFps.length!==2||!e.videoFps.every(s=>wt(s)&&s>0)||e.videoFps[0]/e.videoFps[1]<1||e.videoFps[0]/e.videoFps[1]>240))throw new Error("Expected videoFps [numerator, denominator].");let r=new Set,o=0;for(let s of e.cuts){if(!s||typeof s.id!="string"||!s.id.trim()||r.has(s.id)||typeof s.track!="string"||!s.track.trim()||!Tn(s.programSamples)||!Tn(s.sourceSamples)||!Number.isSafeInteger(s.audioLeadSamples??0)||s.lockedByEditor!==void 0&&typeof s.lockedByEditor!="boolean"||!wt(s.toleranceSamples??n)||(s.toleranceSamples??n)>i||s.picture&&(!s.picture.track||!Tn(s.picture.sourceFrames)))throw new Error("Invalid cut. Use unique IDs and non-negative half-open sample ranges.");if(s.programSamples[0]<o)throw new Error("Overlapping cuts need a separate check per stem.");r.add(s.id),o=s.programSamples[1]}return{rate:t,radius:i,tolerance:n}}function Cn(e,t){return e==="fail"||t==="fail"?"fail":e==="review"||t==="review"?"review":"pass"}function Sn(e,t){e.status=Cn(e.status,t.status);let n=e.findings.at(-1);n&&n.endSample===t.startSample&&n.code===t.code&&n.offsetSamples===t.offsetSamples&&n.matchedTrack===t.matchedTrack?(n.endSample=t.endSample,n.margin!==void 0&&t.margin!==void 0&&(n.margin=Math.min(n.margin,t.margin)),n.peak!==void 0&&t.peak!==void 0&&(n.peak=Math.min(n.peak,t.peak))):e.findings.push(t)}function Mn(e,t,n,i,r,o,s){let l,p=-1;for(let[g,y]of i){let F=o.get(g),I=F&&F.score>=tn?F.lag:0,x=xn(e,t,y,r-I,n),m=I?xn(e,t,y,r,n):x,c=Math.max(m,x),T=m>x?0:I;if(c<=-1||Qt(y,r-T,n))continue;if(l&&c<=l.score){p=Math.max(p,c);continue}l&&(p=Math.max(p,l.score));let h=Math.abs(I)>=s/1e3?Math.min(x,m):-1,u=F&&F.score>=tn&&F.score-F.runnerUp<In;l={track:g,lag:T,score:c,runnerUp:h,uncertain:!!u}}return l&&(l.runnerUp=Math.max(p,l.runnerUp),p>=.82&&(l.uncertain=!0)),l}function Pt(e,t,n){let{rate:i,radius:r,tolerance:o}=$r(e),s=new Map(Object.entries(t)),l={schema:"cutbridge.verify-sync.v1",status:"pass",sampleRate:i,videoFps:e.videoFps,startTimecode:e.startTimecode,dropFrame:e.dropFrame,windowMs:10,toleranceSamples:o,searchSamples:r,cuts:[],uncovered:[]},p=0;for(let g of e.cuts){let[y,F]=g.programSamples,[I,x]=g.sourceSamples,m=g.audioLeadSamples??0,c=g.toleranceSamples??o;y>p&&l.uncovered.push([p,y]),p=F;let T={id:g.id,programSamples:g.programSamples,sourceSamples:g.sourceSamples,track:g.track,audioLeadSamples:m,lockedByEditor:g.lockedByEditor??!1,status:"pass",toleranceSamples:c,windows:0,passWindows:0,reviewWindows:0,failedWindows:0,findings:[]};l.cuts.push(T);let h=new Set,u=s.get(g.track),v=g.unsupported||(g.speed??1)!==1||F-y!==x-I;if(!u||v||F>n.length||I+m<0||x+m>u.length)Sn(T,{code:u?v?"unsupported":"uncovered":"missing-track",status:"review",startSample:y,endSample:F});else for(let _=y;_<F;_+=i){let L=Math.min(F,_+i),d=Math.min(Math.round(i*.08),L-_),w=_+Math.floor((L-_-d)/2),b=U=>I+m+(U-y),O=_n(n,w,d,s,b(w),r,i),$,R=_;for(let U=0;;U++){let P=_+Math.round(U*i/100);if(P>=L)break;let E=Math.min(L,_+Math.round((U+1)*i/100)),G=E-P,A={startSample:P,endSample:E};T.windows++;let a;if(G<i/500||Qt(n,P,G))a={...A,code:G<i/500?"uncovered":"silence",status:"review"};else{let k=Mn(n,P,G,s,b(P),O,i);if(!k||k.score<tn||!O.size){if(P>=R){let D=Math.min(L-P,Math.round(i*.04));$=_n(n,P,D,s,b(P),r,i),R=P+D}$&&(k=Mn(n,P,G,s,b(P),$,i))}if(k&&k.score<.75&&G>=i*.009&&E+Math.floor(G/2)<=F){let D=P+Math.floor(G/2),B=Mn(n,D,G,s,b(D),O,i);B&&B.track!==g.track&&!B.uncertain&&B.score>Math.max(.7,k.score)&&B.score-B.runnerUp>=In&&(k=B,A.startSample=D,A.endSample=D+G)}!k||k.score<tn||k.uncertain||k.score-k.runnerUp<In?a={...A,code:"ambiguous",status:"review",...k?{peak:en(k.score),margin:en(k.score-k.runnerUp)}:{}}:(k.track!==g.track||Math.abs(k.lag)>c)&&(a={...A,status:"fail",code:k.track!==g.track?"wrong-track":"offset",matchedTrack:k.track,offsetSamples:k.lag,peak:en(k.score),margin:en(k.score-k.runnerUp)}),k&&k.track===g.track&&a?.status!=="review"&&h.add(k.lag)}a?(a.status==="fail"?T.failedWindows++:T.reviewWindows++,Sn(T,a)):T.passWindows++}}T.audioStatus=T.status,T.audioOffsetSamples=h.size===1&&!T.reviewWindows&&!T.findings.some(_=>_.code==="wrong-track")?[...h][0]:null,g.picture&&Sn(T,{code:"ambiguous-picture",status:"review",startSample:y,endSample:F}),l.status=Cn(l.status,T.status)}return n.length>p&&l.uncovered.push([p,n.length]),l.uncovered.length&&(l.status=Cn(l.status,"review")),l}function Lt(e,t=48e3,n){let i=e.tracks.filter(s=>["audio","voiceover","bgm"].includes(s.kind));if(!n&&i.length>1)throw new Error("Choose trackId explicitly for a multi-track timeline.");let r=n?e.tracks.find(s=>s.id===n):i[0]??e.tracks.find(s=>s.kind==="video");if(!r)throw new Error("Choose an existing timeline track.");let o=s=>Math.round(s*t);return{version:1,sampleRate:t,videoFps:[e.fps.num,e.fps.den],dropFrame:e.fps.dropFrame,startTimecode:e.startTimecode,cuts:r.clips.map(s=>({id:s.id,track:s.assetId||s.sourcePath||s.id,programSamples:[o(H(s.timelineIn)),o(H(s.timelineOut))],sourceSamples:[o(H(s.sourceIn)),o(H(s.sourceOut))],lockedByEditor:!!r.locked,speed:s.speed,...s.speedPoints?.length||s.audioFade||s.transitionIn||s.transitionOut||!s.enabled||r.muted?{unsupported:"mixed or transformed clip"}:{}}))}}function Qe(e){let t=e.replace(/\\/g,"/").replace(/\/+$/,""),n=t.lastIndexOf("/");return n>=0?t.slice(n+1):t}function Rt(e){let t=Qe(e),n=t.lastIndexOf(".");return n>0?t.slice(n).toLowerCase():""}function nn(e){let t=Qe(e),n=t.lastIndexOf(".");return(n>0?t.slice(0,n):t).toLowerCase()}function De(e){return Math.round(e*1e3)/1e3}function Er(e){if(!e)return"";let t=e.trim();if(!t.startsWith("file://"))return t;try{let n=new URL(t),i=decodeURIComponent(n.pathname);return/^\/[A-Za-z]:\//.test(i)&&(i=i.slice(1)),i}catch{return decodeURIComponent(t.replace(/^file:\/\/localhost/,"").replace(/^file:\/\//,""))}}function wn(e,t){if(!e)return{...t};let n=Number(V(e,"timebase")??"")||Math.round(t.num/t.den);return(V(e,"ntsc")??"FALSE").toUpperCase()==="TRUE"?{num:n*1e3,den:1001,dropFrame:n===30||n===60}:{num:n,den:1,dropFrame:!1}}function Rn(e){let t=1,n=1,i=0;for(let r of me(e,"filter")){let o=Z(r,"effect");if(!o)continue;let s=(V(o,"effectid")??"").toLowerCase(),l=me(o,"parameter");if(s==="timeremap"){let p=l.find(y=>(V(y,"parameterid")??"").toLowerCase()==="speed"),g=Number(V(p,"value")??"100");Number.isFinite(g)&&g>0&&(t=Math.round(g/100*1e4)/1e4)}else if(s==="opacity"){let p=l.find(y=>(V(y,"parameterid")??"").toLowerCase()==="opacity"),g=Number(V(p,"value")??"100");Number.isFinite(g)&&(n=Math.max(0,Math.min(1,g/100)))}else if(s==="audiolevels"){let p=l.find(y=>(V(y,"parameterid")??"").toLowerCase()==="level"),g=Number(V(p,"value")??"1");Number.isFinite(g)&&(i=nt(g))}}return{speed:t,opacity:n,volumeDb:i}}function Li(e,t){e.tag==="file"&&e.attrs.id&&(Z(e,"pathurl")||Z(e,"name"))&&(t.has(e.attrs.id)||t.set(e.attrs.id,e));for(let n of e.children)Li(n,t)}function Ar(e,t,n){if(!t||e.sourceFormat!=="xmeml"||!/<xmeml\b/i.test(t))return!1;let i;try{i=It(t)}catch{return!1}let r=Z(i,"sequence");if(r||(r=Z(Z(Z(i,"project"),"children"),"sequence")),!r)return!1;let o=e.fps,s=Pe(e),l=new Map;Li(i,l);let p=new Map(e.assets.map(d=>[d.id,d])),g=new Map(e.assets.filter(d=>d.path).map(d=>[d.path,d])),y=1;function F(d,w,b){if(!d)return;let O=d.attrs.id??"",$=(O?l.get(O):void 0)??d;if(O&&p.has(O))return p.get(O);let R=V($,"pathurl"),U=Er(R);if(U&&g.has(U))return g.get(U);let P=V($,"name")||(U?Qe(U):O||"Nested Media"),E=wn(Z($,"rate"),b),G=Number(V($,"duration")??"300")||300,A=Z($,"timecode"),a=V(Z(A,"reel"),"name")||Fe(U||P,e.assets.length+1),k=O||`nest-file-${e.assets.length+1}`,D=w==="video"&&/\.(png|jpe?g|webp|tiff?|heic|avif|bmp)$/i.test(U)?"image":w,B={id:k,name:P,path:U,reelName:a,mediaType:D,duration:ce(G,E),fps:E,...D!=="audio"?{width:e.width,height:e.height}:{},hasVideo:D!=="audio",hasAudio:D!=="image"};return e.assets.push(B),p.set(k,B),U&&g.set(U,B),B}function I(d,w,b,O,$,R,U,P,E){let G=[],A=[],a=0;if(E>8)return{clips:G,markers:A,trimmedOutCount:a};let k=wn(Z(d,"rate"),o),D=Z(d,"media"),B=Z(D,"video"),N=Z(D,"audio"),z=f=>{let M=te(f,b),j=$===1?M:Be(M,1/$);return le(w,j)};for(let f of me(d,"marker")){let M=Number(V(f,"in")??"0"),j=Number(V(f,"out")??"-1"),W=ce(Math.max(0,M),k);if(J(W,b)<0||J(W,O)>0)continue;let Y=V(f,"name")||`Nested Marker ${A.length+1}`,K=V(f,"comment")??"",q=j>M?Be(ce(j-M,k),$===1?1:1/$):void 0;A.push({id:`nest-m-${y++}`,name:Y,note:K,time:z(W),...q?{duration:q}:{},color:"cyan",origin:"user"})}return me(B,"track").forEach((f,M)=>{for(let j of me(f,"generatoritem")){let W=Number(V(j,"start")??"0"),Y=Number(V(j,"end")??"0");if(Y<=W)continue;let K=ce(W,k),q=ce(Y,k),ee=We(K,b),ne=ot(q,O);if(J(ne,ee)<=0){a++;continue}let ae=Z(j,"effect"),se=me(ae,"parameter").find(ie=>(V(ie,"parameterid")??"").toLowerCase()==="str"),de=(V(se,"value")??V(j,"name")??"").trim();if(!de)continue;let ge=z(ee),be=z(ne);G.push({domain:"subtitle",laneOffset:M,clip:{id:`${j.attrs.id||`nest-sub-${y++}`}-flat`,name:de.split(`
`)[0].slice(0,40),sourceIn:re(o.num),sourceOut:te(be,ge),timelineIn:ge,timelineOut:be,speed:1,volumeDb:0,opacity:1,enabled:R&&(V(j,"enabled")??"TRUE").toUpperCase()!=="FALSE",text:de}})}for(let j of me(f,"clipitem")){let W=Number(V(j,"start")??"0"),Y=Number(V(j,"end")??"0");if(Y<=W)continue;let K=Math.max(0,Number(V(j,"in")??"0")),q=Math.max(K+1,Number(V(j,"out")??String(Y-W))),ee=ce(W,k),ne=ce(Y,k),ae=We(ee,b),se=ot(ne,O);if(J(se,ae)<=0){a++;continue}let de=Rn(j),ge=R&&(V(j,"enabled")??"TRUE").toUpperCase()!=="FALSE",be=Z(j,"sequence"),ie=te(ae,ee),$e=te(se,ae),Ce=le(ce(K,k),Be(ie,de.speed)),Ee=le(Ce,Be($e,de.speed)),we=z(ae),Oe=z(se);if(be){let Xe=I(be,we,Ce,Ee,$*de.speed,ge,U*de.opacity,P+de.volumeDb,E+1);G.push(...Xe.clips.map(at=>({...at,laneOffset:at.laneOffset+M}))),A.push(...Xe.markers),a+=Xe.trimmedOutCount;continue}let Me=F(Z(j,"file"),"video",k),He=V(j,"name")||Me?.name||`Nested Clip ${y}`;G.push({domain:"video",laneOffset:M,clip:{id:`${j.attrs.id||`nest-v-${y++}`}-flat-${y++}`,name:He,assetId:Me?.id,sourcePath:Me?.path,reelName:Me?.reelName??Fe(Me?.path||He,y),sourceIn:Ce,sourceOut:Ee,timelineIn:we,timelineOut:Oe,speed:Math.round($*de.speed*1e4)/1e4,volumeDb:P+de.volumeDb,opacity:Math.round(U*de.opacity*1e4)/1e4,enabled:ge,metadata:{flattenedFromNest:d.attrs.id??"nested-sequence"}}})}}),me(N,"track").forEach((f,M)=>{for(let j of me(f,"clipitem")){let W=Number(V(j,"start")??"0"),Y=Number(V(j,"end")??"0");if(Y<=W)continue;let K=Math.max(0,Number(V(j,"in")??"0")),q=Math.max(K+1,Number(V(j,"out")??String(Y-W))),ee=ce(W,k),ne=ce(Y,k),ae=We(ee,b),se=ot(ne,O);if(J(se,ae)<=0){a++;continue}let de=Rn(j),ge=R&&(V(j,"enabled")??"TRUE").toUpperCase()!=="FALSE",be=te(ae,ee),ie=te(se,ae),$e=le(ce(K,k),Be(be,de.speed)),Ce=le($e,Be(ie,de.speed)),Ee=z(ae),we=z(se),Oe=F(Z(j,"file"),"audio",k),Me=V(j,"name")||Oe?.name||`Nested Audio ${y}`;G.push({domain:"audio",laneOffset:M,clip:{id:`${j.attrs.id||`nest-a-${y++}`}-flat-${y++}`,name:Me,assetId:Oe?.id,sourcePath:Oe?.path,reelName:Oe?.reelName??Fe(Oe?.path||Me,y),sourceIn:$e,sourceOut:Ce,timelineIn:Ee,timelineOut:we,speed:Math.round($*de.speed*1e4)/1e4,volumeDb:P+de.volumeDb,opacity:1,enabled:ge,metadata:{flattenedFromNest:d.attrs.id??"nested-sequence"}}})}}),{clips:G,markers:A,trimmedOutCount:a}}let x=Z(r,"media"),m=me(Z(x,"video"),"track"),c=me(Z(x,"audio"),"track"),T=new Set,h=[],u=[],v=[];function _(d,w){for(let b of d)for(let O of me(b,"clipitem")){let $=Z(O,"sequence");if(!$)continue;let R=O.attrs.id||V(O,"name")||"nested-clip",U=V(O,"name")||R,P=$.attrs.id||V($,"name")||"nested-sequence",E=Number(V(O,"start")??"0"),G=Number(V(O,"end")??"0");if(G<=E)continue;let A=Math.max(0,Number(V(O,"in")??"0")),a=Math.max(A+1,Number(V(O,"out")??String(G-E))),k=ce(E,o),D=ce(G,o),B=wn(Z($,"rate"),o),N=ce(A,B),z=ce(a,B),X=Rn(O),S=(V(O,"enabled")??"TRUE").toUpperCase()!=="FALSE",f=I($,k,N,z,X.speed,S,X.opacity,X.volumeDb,1);T.add(R);for(let Y of e.tracks){let K=Y.clips.findIndex(q=>q.id===R||q.name===U&&J(q.timelineIn,k)===0&&J(q.timelineOut,D)===0);if(K>=0){Y.clips.splice(K,1);for(let q of f.clips)q.domain===w&&q.laneOffset===0?Y.clips.push(q.clip):q.domain==="video"?h.push(q):q.domain==="audio"?u.push(q):v.push(q);break}}e.markers.push(...f.markers);let M=`${oe(k,o)}\u2013${oe(D,o)}`,j=`${oe(N,B)}\u2013${oe(z,B)}`,W=f.clips.length>0?`${f.clips.length} inner clip(s) flattened`:`0 inner clips (empty nested sequence flattened to ${G-E}f gap)`;e.markers.push({id:`cb-repair-nest-${R}`,name:`[CutBridge Repair] Flattened nest: ${U} (${P})`,note:`Master ${M} (${E}\u2013${G}f) \u2190 Nested "${P}" ${j} (${A}\u2013${a}f); ${W}${f.trimmedOutCount?`; ${f.trimmedOutCount} out-of-window clip(s) trimmed`:""}.`,time:k,duration:te(D,k),color:"purple",origin:"cutbridge-downgrade"}),n.push({pass:"flatten-nests",code:f.clips.length>0?"nest-flattened":"empty-nest-flattened",severity:"applied",clipId:R,timecode:oe(k,o),summary:`Flattened FCP7 nested sequence "${U}" (${P}): master ${M} \u2190 child ${j} (${W}).`,details:{parentId:R,innerId:P,parentFrames:[E,G],childSourceFrames:[A,a],innerClipsFlattened:f.clips.length,trimmedOutClips:f.trimmedOutCount}})}}if(_(m,"video"),_(c,"audio"),T.size===0)return!1;let L=(d,w,b,O)=>{let $=new Map;for(let R of d){let U=$.get(R.laneOffset)??[];U.push(R.clip),$.set(R.laneOffset,U)}for(let[,R]of[...$.entries()].sort((U,P)=>U[0]-P[0])){let P=e.tracks.filter(E=>w==="overlay"?E.kind==="video"||E.kind==="overlay":E.kind===w).length;e.tracks.push({id:`${b}${P+1}`,name:`${b.toUpperCase()}${P+1} ${O}`,kind:w,index:P,clips:R})}};return h.length&&L(h,"overlay","v","Nested Overlay"),u.length&&L(u,"audio","a","Nested Audio"),v.length&&L(v,"subtitle","s","Nested Subtitles"),e.importWarnings?.length&&(e.importWarnings=e.importWarnings.filter(d=>!(d.feature==="Nested sequence omitted"&&(!d.clipId||T.has(d.clipId))))),Ge(e.tracks,s),!0}function Nr(e){let t=[...e].sort((n,i)=>{let r=J(n.timelineIn,i.timelineIn);return r!==0?r:J(n.timelineOut,i.timelineOut)});for(let n=1;n<t.length;n++)if(J(t[n-1].timelineOut,t[n].timelineIn)>0)return!0;return!1}function Fn(e){let t=[...e].sort((i,r)=>{let o=J(i.timelineIn,r.timelineIn);return o!==0?o:J(i.timelineOut,r.timelineOut)}),n=[];for(let i of t){let r=!1;for(let o of n){let s=o[o.length-1];if(J(s.timelineOut,i.timelineIn)<=0){o.push(i),r=!0;break}}r||n.push([i])}return n}function Dr(e,t){let n=[],i=!1;for(let x=0;x<e.tracks.length;x++){let m=e.tracks[x];m.kind==="subtitle"&&(n.push(x),Nr(m.clips)&&(i=!0))}if(!i)return!1;let r=[];for(let x of n)r.push(...e.tracks[x].clips);r.sort((x,m)=>{let c=J(x.timelineIn,m.timelineIn);return c!==0?c:J(x.timelineOut,m.timelineOut)});let o=[],s=[];for(let x of r){let m=x.textStyle?.language?.trim().toLowerCase();m&&!o.includes(m)&&o.push(m);let c=x.textStyle?.speaker?.trim();c&&!s.includes(c)&&s.push(c)}let l="interval-coloring",p=[];if(o.length>=2){l="language";let x=new Map;for(let m of r){let c=m.textStyle?.language?.trim().toLowerCase()||"und",T=x.get(c)??[];T.push(m),x.set(c,T)}for(let[m,c]of x){let T=Fn(c);T.forEach((h,u)=>{p.push({label:T.length>1?`${m}#${u+1}`:m,clips:h})})}}else if(s.length>=2&&s.length<=8){l="speaker";let x=new Map;for(let m of r){let c=m.textStyle?.speaker?.trim()||"unassigned",T=x.get(c)??[];T.push(m),x.set(c,T)}for(let[m,c]of x){let T=Fn(c);T.forEach((h,u)=>{p.push({label:T.length>1?`${m}#${u+1}`:m,clips:h})})}}else{l="interval-coloring";let x=Fn(r);for(let m of x)p.push({clips:m})}let g=p.map((x,m)=>({id:`s${m+1}`,name:x.label?`S${m+1} (${x.label})`:`S${m+1}`,kind:"subtitle",index:m,clips:x.clips})),y=n[0],F=e.tracks.filter(x=>x.kind!=="subtitle"),I=Math.min(y,F.length);return F.splice(I,0,...g),e.tracks=F,t.push({pass:"split-caption-lanes",code:"caption-lanes-split",severity:"applied",timecode:oe(r[0].timelineIn,e.fps),summary:`Split ${r.length} overlapping caption cue(s) into ${g.length} conflict-free lanes (${g.map(x=>x.name).join(", ")}) via ${l} with zero timing loss.`,details:{strategy:l,cueCount:r.length,lanes:g.map(x=>({id:x.id,name:x.name,cues:x.clips.length}))}}),!0}function Di(e,t){let n=new Int16Array(e);for(let i=0;i<e;i++)t=Math.imul(t,1664525)+1013904223>>>0,n[i]=(t>>>16)-32768;return n}function Br(e){let t=e.name.trim().toLowerCase();if(t==="mic-late")return"late";if(t==="mic-early")return"early";if(t==="mic-swap")return"wrong-track"}function Pr(e,t){let i;try{i=Lt(e,48e3)}catch{return null}let[r,o]=i.cuts;if(!r||!o||r.track===o.track)return null;let s=Di(48e3*3,48),l=Di(48e3*3,73),p=new Int16Array(48e3*2),g=t==="late"?3840:t==="early"?-3840:0;p.set((t==="wrong-track"?l:s).subarray(48e3-g,2*48e3-g)),p.set(l.subarray(48e3,2*48e3),48e3);let y={[r.track]:s,[o.track]:l};return{report:Pt(i,y,p),sampleRate:48e3,program:p,references:y}}function Bi(e,t){switch(e.code){case"wrong-track":return`Replace mic ${e.matchedTrack} with ${t?.track}.`;case"wrong-camera":return`Switch from ${e.matchedTrack} to ${t?.picture?.track}.`;case"picture-offset":case"offset":return`Move ${e.code==="offset"?"audio":"picture"} ${Math.abs(e.offsetSamples)} samples ${e.offsetSamples>0?"earlier":"later"}.`;case"missing-track":return"Relink the reference recording and check again.";case"ambiguous-picture":return"Check source frames around this edit.";case"ambiguous":return"Solo the microphone and check against the slate.";case"unsupported":return"Check speed, fades and transitions by ear.";case"silence":return"Listen to the surrounding words and verify the pause.";case"uncovered":return"Check the uncovered range and the export length."}}function Lr(e,t,n,i,r){let o=!1,s=e.tracks.filter(c=>c.kind==="audio"||c.kind==="voiceover"||c.kind==="bgm"),l=tt(e),p=new Map(l.map(c=>[c.clip.id,c])),g=new Map(e.assets.map(c=>[c.id,c])),y=new Map(e.assets.filter(c=>c.path).map(c=>[c.path,c]));if(typeof t.syncOffsetMs=="number"&&Number.isFinite(t.syncOffsetMs)&&Math.abs(t.syncOffsetMs)>.001){let c=e.audioSampleRate??48e3,T=Math.round(t.syncOffsetMs/1e3*c),h=Re(t.syncOffsetMs/1e3),u=re(e.fps.num);for(let v of s)for(let _ of v.clips){let L=De(H(_.sourceIn)),d=le(_.sourceIn,h),w=J(d,u)<0?u:d,b=te(w,_.sourceIn);_.sourceIn=w,_.sourceOut=le(_.sourceOut,b);let O=De(H(_.sourceIn));i.push({cutId:_.id,clipId:_.id,clipName:_.name,offsetSamples:T,offsetMs:De(t.syncOffsetMs),sampleRate:c,sourceInBeforeSec:L,sourceInAfterSec:O,applied:!0,lockedByEditor:!!v.locked,verifiedResidualSamples:0}),n.push({pass:"fix-sync",code:"sync-offset-fixed",severity:"applied",clipId:_.id,trackId:v.id,timecode:oe(_.timelineIn,e.fps),summary:`Shifted audio source for "${_.name}" by ${t.syncOffsetMs>0?"+":""}${De(t.syncOffsetMs)}ms (${T>0?"+":""}${T} samples @ ${c} Hz) to align with picture.`}),o=!0}return o}let F=t.syncProbeMode??Br(e),I=!t.syncReport&&F?Pr(e,F):null,x=t.syncReport??I?.report;if(x){let c=x.sampleRate,T=re(e.fps.num);for(let h of x.cuts){let u=p.get(h.id)??l.find(L=>(L.track.kind==="audio"||L.track.kind==="voiceover"||L.track.kind==="bgm")&&(L.clip.assetId===h.track||L.clip.sourcePath===h.track||L.clip.name===h.track)),v=h.findings.find(L=>L.code==="offset"&&typeof L.offsetSamples=="number"),_=h.findings.find(L=>L.code==="wrong-track");if(v&&u){let L=v.offsetSamples,d=De(L*1e3/c),w=De(H(u.clip.sourceIn)),b=oe(u.clip.timelineIn,e.fps);if(h.lockedByEditor&&!t.forceLocked)i.push({cutId:h.id,clipId:u.clip.id,clipName:u.clip.name,offsetSamples:L,offsetMs:d,sampleRate:c,sourceInBeforeSec:w,sourceInAfterSec:w,applied:!1,lockedByEditor:!0,verifiedResidualSamples:L}),e.markers.push({id:`cb-repair-sync-lock-${u.clip.id}`,name:`[CutBridge Repair] Locked sync offset: ${u.clip.name} (${d>0?"+":""}${d}ms)`,note:`${Bi(v,h)} Cut is locked by editor; unlock or pass --force-locked to apply.`,time:u.clip.timelineIn,color:"yellow",origin:"cutbridge-downgrade"}),n.push({pass:"fix-sync",code:"sync-offset-locked",severity:"review",clipId:u.clip.id,trackId:u.track.id,timecode:b,summary:`Detected ${d>0?"+":""}${d}ms (${L} samples) offset on editor-locked cut "${u.clip.name}"; skipped auto-slip and added review marker.`}),o=!0;else{let O={value:L,rate:c},$=le(u.clip.sourceIn,O),R=J($,T)<0?T:$,U=te(R,u.clip.sourceIn);u.clip.sourceIn=R,u.clip.sourceOut=le(u.clip.sourceOut,U);let P=De(H(u.clip.sourceIn)),E=0;if(I){let G=new Int16Array(I.program.length),A=I.references[h.track];if(A){let a=Math.round(H(U)*c),k=F==="late"?3840:F==="early"?-3840:0,D=c+a-k;G.set(A.subarray(D,D+c),0),G.set(I.program.subarray(c,2*c),c);let B=Lt(e,c),N={...B,cuts:B.cuts.map((X,S)=>S===0?{...X,sourceSamples:[c,2*c]}:X)};E=Pt(N,I.references,G).cuts[0]?.audioOffsetSamples??0}}e.markers.push({id:`cb-repair-sync-${u.clip.id}`,name:`[CutBridge Repair] Sync fixed: ${u.clip.name} (${d>0?"+":""}${d}ms)`,note:`Applied deterministic slip ${L>0?"+":""}${L} samples (${d>0?"+":""}${d}ms @ ${c} Hz): sourceIn ${w}s \u2192 ${P}s. ${Bi(v,h)}`,time:u.clip.timelineIn,color:"green",origin:"cutbridge-downgrade"}),i.push({cutId:h.id,clipId:u.clip.id,clipName:u.clip.name,offsetSamples:L,offsetMs:d,sampleRate:c,sourceInBeforeSec:w,sourceInAfterSec:P,applied:!0,lockedByEditor:!1,verifiedResidualSamples:E}),n.push({pass:"fix-sync",code:"sync-offset-fixed",severity:"applied",clipId:u.clip.id,trackId:u.track.id,timecode:b,summary:`Fixed ${d>0?"+":""}${d}ms (${L>0?"+":""}${L} samples) sync offset on "${u.clip.name}": sourceIn ${w}s \u2192 ${P}s (residual ${E??0} samples).`,details:{offsetSamples:L,offsetMs:d,sampleRate:c,sourceInBeforeSec:w,sourceInAfterSec:P,verifiedResidualSamples:E}}),o=!0}}if(_){let L=g.get(h.track)??y.get(h.track),d=_.matchedTrack??"unknown-mic",w=g.get(d)??y.get(d),b=L?.path||L?.name||h.track,O=w?.path||w?.name||d,$=oe({value:_.startSample,rate:c},e.fps),R=oe({value:_.endSample,rate:c},e.fps),U=!1;t.applyMicSwap&&u&&L&&(u.clip.assetId=L.id,u.clip.sourcePath=L.path,u.clip.reelName=L.reelName??u.clip.reelName,U=!0);let P=`Replace wrong mic ${O} with ${b} on cut ${h.id} (${$}\u2013${R}).`;r.push({cutId:h.id,clipId:u?.clip.id,clipName:u?.clip.name,trackId:u?.track.id,timecode:$,endTimecode:R,expectedSource:b,detectedSource:O,action:"replace-wrong-mic",applied:U,manualReviewRequired:!U,recommendation:P}),e.markers.push({id:`cb-repair-micswap-${h.id}`,name:`[CutBridge Repair] Mic swap plan: ${u?.clip.name??h.id} (${Qe(O)} \u2192 ${Qe(b)})`,note:`${P} Samples [${_.startSample}, ${_.endSample}) @ ${c} Hz.`,time:{value:_.startSample,rate:c},duration:{value:_.endSample-_.startSample,rate:c},color:"orange",origin:"cutbridge-downgrade"}),n.push({pass:"fix-sync",code:U?"mic-swap-applied":"mic-swap-plan-generated",severity:U?"applied":"plan",clipId:u?.clip.id,trackId:u?.track.id,timecode:$,summary:`${U?"Applied":"Generated"} wrong-mic swap plan for "${u?.clip.name??h.id}": ${Qe(O)} \u2192 ${Qe(b)} (${$}\u2013${R}).`,details:{cutId:h.id,expectedSource:b,detectedSource:O,applied:U}}),o=!0}}return o}let m=e.tracks.find(c=>c.kind==="video"&&c.index===0)??e.tracks.find(c=>c.kind==="video");if(m&&s.length>0){let c=e.audioSampleRate??48e3,T=re(e.fps.num);for(let h of s)if(h.clips.length===m.clips.length)for(let u=0;u<h.clips.length;u++){let v=m.clips[u],_=h.clips[u],L=H(te(_.timelineIn,v.timelineIn));if(Math.abs(L)>.005&&Math.abs(L)<=.5){let d=Math.round(L*c),w=De(L*1e3),b=De(H(_.timelineIn)),O=te(v.timelineIn,_.timelineIn);_.timelineIn=v.timelineIn,_.timelineOut=We(T,le(_.timelineOut,O));let $=De(H(_.timelineIn));e.markers.push({id:`cb-repair-av-align-${_.id}`,name:`[CutBridge Repair] Aligned A/V slip: ${_.name} (${w>0?"+":""}${w}ms)`,note:`Aligned audio clip "${_.name}" timelineIn from ${b}s to ${$}s to match "${v.name}".`,time:_.timelineIn,color:"green",origin:"cutbridge-downgrade"}),i.push({cutId:_.id,clipId:_.id,clipName:_.name,offsetSamples:d,offsetMs:w,sampleRate:c,sourceInBeforeSec:b,sourceInAfterSec:$,applied:!0,lockedByEditor:!!h.locked,verifiedResidualSamples:0}),n.push({pass:"fix-sync",code:"av-timeline-slip-fixed",severity:"applied",clipId:_.id,trackId:h.id,timecode:oe(_.timelineIn,e.fps),summary:`Aligned paired A/V slip of ${w>0?"+":""}${w}ms on "${_.name}" to match "${v.name}".`}),o=!0}}}return o}var On=new Set([".mxf",".mov",".r3d",".braw",".ari",".dng",".prores",".wav",".aiff"]),Ur=new Set([".mp4",".m4v",".webm",".mkv",".avi",".mp3",".aac"]),jr=/prores|dnx|cineform|raw|uncompressed|pcm|exr|dpx|jpeg2000/i,zr=/h264|avc|hevc|h265|vp9|av1|mpeg4|mp4a|aac|mp3/i;function Kr(e,t,n,i,r,o,s){let l=[],p=Rt(e),g=Qe(e).toLowerCase(),y=nn(e),F=Rt(s.relativePath),I=Qe(s.relativePath).toLowerCase(),x=nn(s.relativePath),m=s.relativePath.replace(/\\/g,"/").toLowerCase(),c=0;if(typeof s.durationSec=="number"&&Number.isFinite(s.durationSec)&&s.durationSec>0)if(s.durationSec+.04<n)c=-20,l.push(`duration ${De(s.durationSec)}s < required ${De(n)}s`);else{c+=15,l.push(`covers source out (${De(s.durationSec)}s >= ${De(n)}s)`);let b=t?H(t.duration):n,O=Math.abs(s.durationSec-b);O<=.1?(c+=10,l.push("exact duration match")):O<=1&&(c+=5,l.push("close duration match"))}let T=0;typeof s.fps=="number"&&Number.isFinite(s.fps)&&s.fps>0&&(Math.abs(s.fps-i)<=.02?(T=20,l.push(`exact fps match (${De(s.fps)})`)):Math.abs(s.fps/i-2)<.02||Math.abs(i/s.fps-2)<.02?(T=8,l.push(`integer multiple fps (${De(s.fps)} vs ${De(i)})`)):l.push(`fps mismatch (${De(s.fps)} vs ${De(i)})`));let h=0;p&&F===p?(h+=10,l.push(`exact extension ${F}`)):On.has(F)?(h+=10,l.push(`master/mezzanine container (${F})`)):Ur.has(F)&&(h+=3,l.push(`compressed/proxy container (${F})`)),s.codec?jr.test(s.codec)?(h+=10,l.push(`mezzanine/master codec (${s.codec})`)):zr.test(s.codec)&&(h+=3,l.push(`delivery/proxy codec (${s.codec})`)):p&&F!==p&&On.has(F)&&On.has(p)&&(h+=6,l.push(`preferred master substitute for ${p}`)),/(?:^|\/)(?:proxy|proxies|lowres|preview)(?:\/|$|_|-)/i.test(m)?(h-=8,l.push("proxy directory penalty")):/(?:^|\/)(?:master|masters|camera|raw|original|rushes|ocf)(?:\/|$|_|-)/i.test(m)&&(h+=4,l.push("master directory signal"));let u=0;if(o&&s.startTimecode&&s.startTimecode.trim()===o.trim()&&(u+=12,l.push(`start TC match (${s.startTimecode})`)),s.resolution&&r)if(s.resolution===r)u+=8,l.push(`resolution match (${s.resolution})`);else{let[b,O]=s.resolution.split("x").map(Number),[$,R]=r.split("x").map(Number);b&&O&&$&&R&&Math.abs(b/O-$/R)<.02&&(u+=4,l.push(`aspect ratio match (${s.resolution})`))}let v=0;I===g?(v+=8,l.push("exact filename match")):x===y&&(v+=4,l.push("same stem match"));let _=e.replace(/\\/g,"/").toLowerCase().split(/[/_.\-\s]+/).filter(b=>b.length>=2&&b!=="lost"&&b!==y);if(t?.reelName){let b=t.reelName.toLowerCase().split(/[_\-\s]+/).filter(O=>O.length>=2&&O!==y);_.push(...b)}let L=m.split("/").slice(0,-1).join("/"),d=0;for(let b of new Set(_))L.includes(b)&&d++;if(d>0){let b=Math.min(7,d*4);v+=b,l.push(`path/reel fingerprint match (+${b})`)}let w=Math.max(0,Math.min(100,c+T+h+u+v));return{...s,score:w,breakdown:{duration:c,fps:T,codecAndContainer:h,timecodeAndResolution:u,pathAndFingerprint:v,total:w,notes:l}}}function Hr(e,t,n,i,r){let o=!1,s=e.fps.num/e.fps.den,l=`${e.width}x${e.height}`,p=tt(e),g=new Map;for(let I of e.assets){if(!I.path?.trim())continue;let x=g.get(I.path)??[];x.push(I),g.set(I.path,x)}let y=t.relinkCandidates??[],F=t.relinkCandidatesByPath??{};for(let[I,x]of g){let m=Qe(I).toLowerCase(),c=nn(I),T=F[I];if(!T&&y.length>0){let R=y.filter(U=>Qe(U.relativePath).toLowerCase()===m);T=R.length>0?R:y.filter(U=>nn(U.relativePath)===c)}if(!T||T.length===0){if(x.some(U=>!!U.missing)||!!e.importWarnings?.some(U=>U.category==="media"&&U.message.includes(I))){let U=`No relink candidates supplied for "${I}". Pass --relink <media-dir> or --candidates <json> to score candidates.`;r.push({from:I,assetIds:x.map(P=>P.id),confidence:"unresolved",requiresConfirmation:!0,applied:!1,margin:0,reason:U,candidates:[]}),n.push({pass:"disambiguate-relink",code:"relink-candidates-needed",severity:"review",summary:U,details:{from:I}})}continue}let h=0;for(let{clip:R}of p)(R.sourcePath===I||R.assetId&&x.some(U=>U.id===R.assetId))&&(h=Math.max(h,H(R.sourceOut)));let u=T.map(R=>Kr(I,x[0],h,s,l,e.startTimecode,R)).sort((R,U)=>{if(U.score!==R.score)return U.score-R.score;let P=Rt(R.relativePath)===Rt(I)?1:0,E=Rt(U.relativePath)===Rt(I)?1:0;if(E!==P)return E-P;let G=(U.bytes??0)-(R.bytes??0);return G!==0?G:R.relativePath.localeCompare(U.relativePath)}),v=u[0],_=u[1],L=_?v.score-_.score:v.score,d=u.length===1||L>=12&&v.score>=16,w=d?"high":"review",b=!d,O=d||!!t.applyRecommendedRelink;i[I]={relativePath:v.relativePath,...v.sha256?{sha256:v.sha256}:{},confidence:w};let $=u.length===1?`Unique candidate "${v.relativePath}" (score ${v.score}/100).`:d?`Preferred "${v.relativePath}" (${v.score} pts) leads runner-up "${_.relativePath}" (${_.score} pts) by +${L} pts (${v.breakdown.notes.join("; ")}).`:`Ambiguous tie/narrow margin (+${L} pts) between "${v.relativePath}" (${v.score} pts) and "${_.relativePath}" (${_.score} pts); manual card confirmation required.`;if(O){for(let R of x)R.path=v.relativePath,R.missing=!1;for(let{clip:R}of p)(R.sourcePath===I||R.assetId&&x.some(U=>U.id===R.assetId))&&(R.sourcePath=v.relativePath);e.importWarnings?.length&&(e.importWarnings=e.importWarnings.filter(R=>!(R.feature==="Ambiguous media"&&R.message.includes(I)))),e.markers.push({id:`cb-repair-relink-${x[0].id}`,name:`[CutBridge Repair] Relinked: ${Qe(I)} \u2192 ${v.relativePath}`,note:$,time:re(e.fps.num),color:"green",origin:"relink"}),o=!0}else e.markers.push({id:`cb-repair-relink-confirm-${x[0].id}`,name:`[CutBridge Repair] Confirm relink: ${Qe(I)} (${u.length} candidates)`,note:`${$} Candidates: ${u.map(R=>`${R.relativePath} [${R.score}pts]`).join(", ")}.`,time:re(e.fps.num),color:"yellow",origin:"relink"}),o=!0;r.push({from:I,assetIds:x.map(R=>R.id),confidence:w,requiresConfirmation:b,applied:O,selectedPath:v.relativePath,margin:L,reason:$,candidates:u}),n.push({pass:"disambiguate-relink",code:O?"relink-disambiguated":"relink-confirmation-required",severity:O?"applied":"review",summary:$,details:{from:I,selectedPath:v.relativePath,confidence:w,margin:L,candidateCount:u.length,applied:O}})}return o}function Pi(e,t,n){let i=Pe(e);return{durationFrames:pe(i,e.fps),durationSec:De(H(i)),durationTimecode:oe(i,e.fps),trackCount:e.tracks.length,clipCount:tt(e).length,markerCount:e.markers.length,lintErrors:n.errorCount,lintWarnings:n.warningCount,fidelityGrade:t.grade,fidelityScore:t.score,redItems:t.summary.red,yellowItems:t.summary.yellow}}function $n(e,t={}){let n=t.targetFormat??e.sourceFormat,i=!!(t.flattenNests||t.splitCaptionLanes||t.fixSync||t.disambiguateRelink),r=!!(t.allSafe||!i),o={flattenNests:!!(t.flattenNests||r),splitCaptionLanes:!!(t.splitCaptionLanes||r),fixSync:!!(t.fixSync||r),disambiguateRelink:!!(t.disambiguateRelink||r)},s={checkMediaExists:!!t.checkMediaExists,mediaRoot:t.mediaRoot,injectDowngradeMarkers:!1},l=_t(e,{checkMediaExists:!!t.checkMediaExists,mediaRoot:t.mediaRoot}),p=xt(e,n,s),g=Pi(e,p,l),y=yt(e),F=[],I=[],x=[],m={},c=[],T=!1;o.flattenNests&&Ar(y,t.rawContent,F)&&(T=!0),o.splitCaptionLanes&&Dr(y,F)&&(T=!0),o.fixSync&&Lr(y,t,F,I,x)&&(T=!0),o.disambiguateRelink&&Hr(y,t,F,m,c)&&(T=!0),y=jt(zt(y));let h=bt(y,n,{sourceTool:t.sourceTool}),u=_t(y,{checkMediaExists:!!t.checkMediaExists,mediaRoot:t.mediaRoot}),v=xt(y,n,{...s,serialized:h.content}),_=Pi(y,v,u),L=Yt(e,y);return{schema:"cutbridge.repair.v1",sourceFormat:e.sourceFormat,targetFormat:n,enabledPasses:o,before:g,after:_,changed:T,actions:F,syncAdjustments:I,micSwapPlan:x,relinkPlan:{recommendedMap:m,confirmationChecklist:c},diff:L,repairedIr:y,beforeReport:p,afterReport:v,beforeLint:l,afterLint:u,output:h}}var Xr="0.8.0",Vr=typeof Se<"u"?Se:[];function Wr(e){if(!e)return"";let t=e.replace(/\\/g,"/").split("/").pop()??e,n=t.lastIndexOf(".");return n>0?t.slice(n).toLowerCase():""}function En(e){return e?(e.replace(/\\/g,"/").split("/").pop()??e).toLowerCase():""}function rn(e){switch(e.trim().toLowerCase()){case"capcut":case"jianying":case"jy":return"capcut";case"fcpxmld":case"fcpxml":case"fcp":case"resolve":case"davinci":return"fcpxml";case"xmeml":case"premiere":case"fcp7":case"xml":return"xmeml";case"otio":case"opentimelineio":return"otio";case"edl":case"cmx3600":return"edl";case"manifest":case"shot-manifest":case"shot_manifest":return"manifest";case"srt":return"srt";case"vtt":case"webvtt":return"vtt";case"ass":case"ssa":return"ass";default:throw new Error(`Unknown timeline format "${e}".`)}}function ji(e,t){let n=e.replace(/^\uFEFF/,"").trim(),i=Wr(t),r=En(t);if(i===".fcpxml"||i===".fcpxmld")return"fcpxml";if(i===".otio")return"otio";if(i===".edl")return"edl";if(i===".srt")return"srt";if(i===".vtt")return"vtt";if(i===".ass"||i===".ssa")return"ass";if(r==="draft_content.json"||r==="template.json"||r==="draft_info.json")return"capcut";if(/^\[Script Info\]/im.test(n.slice(0,512))||/^Dialogue:\s*\d+,/im.test(n.slice(0,1024)))return"ass";if(/^WEBVTT\b/i.test(n))return"vtt";if(/<fcpxml\b/i.test(n.slice(0,1024)))return"fcpxml";if(/<xmeml\b/i.test(n.slice(0,1024)))return"xmeml";if(n.startsWith("{"))try{let o=JSON.parse(n);if(typeof o.OTIO_SCHEMA=="string"&&o.OTIO_SCHEMA.startsWith("Timeline."))return"otio";if(o.schema_version==="1.0"&&Array.isArray(o.shots))return"manifest";if(o.materials&&Array.isArray(o.tracks)||o.encrypted===!0)return"capcut"}catch{}else if(fn(n)&&(r.includes("draft")||i===".json"))return"capcut";if(/^(?:TITLE:|FCM:|001\s+)/m.test(n.slice(0,512)))return"edl";if(/\d{1,2}:\d{2}:\d{2},\d{3}\s*-->\s*\d{1,2}:\d{2}:\d{2},\d{3}/.test(n.slice(0,1024)))return"srt";if(/\d{1,2}:\d{2}:\d{2}\.\d{3}\s*-->\s*\d{1,2}:\d{2}:\d{2}\.\d{3}/.test(n.slice(0,1024)))return"vtt";if(i===".xml")return"xmeml";throw new Error(`Could not auto-detect timeline format${t?` for "${t}"`:""}. Supported: .otio, .fcpxml, .xml, .edl, draft_content.json, .shot-manifest.json, .srt, .vtt, .ass.`)}function Nn(e,t){let n=t?.format?rn(t.format):ji(e,t?.fileName);return jt(zt(qt(e,n,{filePath:t?.fileName,name:t?.name})))}function Ui(e,t){let n=new Int16Array(e);for(let i=0;i<e;i++)t=Math.imul(t,1664525)+1013904223>>>0,n[i]=(t>>>16)-32768;return n}function Gr(e){let t=e.name.trim().toLowerCase(),n=t==="mic-late"?"late":t==="mic-early"?"early":t==="mic-swap"?"wrong-track":void 0;if(n)try{let s=Lt(e,48e3),[l,p]=s.cuts;if(l&&p&&l.track!==p.track){let g=Ui(144e3,48),y=Ui(48e3*3,73),F=new Int16Array(48e3*2),I=n==="late"?3840:n==="early"?-3840:0;F.set((n==="wrong-track"?y:g).subarray(48e3-I,2*48e3-I)),F.set(y.subarray(48e3,2*48e3),48e3);let m=Pt(s,{[l.track]:g,[p.track]:y},F).cuts[0],c=m?.findings.find(h=>h.code==="wrong-track");if(c)return{detected:!0,mode:"wrong-track",wrongMic:{cutId:m.id,expected:m.track,detected:c.matchedTrack??"unknown"}};let T=m?.findings.find(h=>h.code==="offset");if(T&&typeof T.offsetSamples=="number")return{detected:!0,mode:n,offsetSamples:T.offsetSamples,offsetMs:Math.round(T.offsetSamples*1e4/48e3)/10}}}catch{}let i=e.tracks.find(o=>o.kind==="video"),r=e.tracks.find(o=>o.kind==="audio"||o.kind==="voiceover");if(i&&r&&i.clips.length===r.clips.length&&i.clips.length>0)for(let o=0;o<i.clips.length;o++){let s=Math.round((H(r.clips[o].timelineIn)-H(i.clips[o].timelineIn))*1e3);if(Math.abs(s)>5&&Math.abs(s)<=500)return{detected:!0,mode:"paired-slip",offsetMs:s,offsetSamples:Math.round(s/1e3*(e.audioSampleRate??48e3))}}return{detected:!1}}function zi(e,t){let n=[...e.markers],i=new Set(n.map(r=>`${r.name}@${pe(r.time,e.fps)}`));for(let r=0;r<t.length;r++){let o=t[r];if(o.severity==="info")continue;let s=`Fix \xB7 ${o.code}`,l=Re(0,e.fps),p=`${s}@${pe(l,e.fps)}`;i.has(p)||(i.add(p),n.push({id:`diag-${r+1}`,name:s,note:`${o.title}: ${o.detail}`,time:l,color:o.severity==="red"?"red":"yellow",origin:"cutbridge-downgrade"}))}return gn({...e,markers:n})}function An(e,t,n,i,r,o){let s=Pe(e),l=Math.round(Ne(e.fps)*1e3)/1e3,p=!!e.fps.dropFrame,g=[];for(let I of e.importWarnings??[])g.push({category:/nested/i.test(I.feature)?"nest":I.category==="media"?"media":"fidelity",severity:I.severity==="red"?"red":"yellow",code:I.feature.toLowerCase().replace(/[^a-z0-9]+/g,"-"),title:I.feature,detail:I.message});for(let I of r.issues)g.push({category:I.ruleId==="clip-overlap"&&/sub|caption|t\d|s\d/i.test(I.trackName??"")?"caption":I.ruleId==="offline-media"?"media":"lint",severity:I.severity==="error"?"red":I.severity==="warning"?"yellow":"info",code:I.ruleId,title:I.ruleId,detail:I.message,timecode:I.timecode});for(let I of i.items){if(I.level==="green")continue;let x=I.feature.toLowerCase().replace(/[^a-z0-9]+/g,"-");g.some(m=>m.code===x&&m.detail===I.message)||g.push({category:I.category==="media"?"media":I.category==="subtitles"?"caption":"fidelity",severity:I.level,code:x,title:I.feature,detail:I.message,timecode:I.timecode})}if(o&&o.length>1)for(let I of e.assets){if(!I.path)continue;let x=En(I.path),m=x.replace(/\.[^.]+$/,""),c=o.filter(T=>{let h=En(T.relativePath);return h===x||h.replace(/\.[^.]+$/,"")===m});c.length>1&&g.push({category:"media",severity:"red",code:"ambiguous-relink-candidates",title:"Ambiguous relink candidates",detail:`${I.path} matches ${c.length} candidates (${c.map(T=>T.relativePath).join(", ")}). Enable Disambiguate Relink to score.`})}let y=Gr(e);y.detected&&(y.mode==="wrong-track"&&y.wrongMic?g.push({category:"sync",severity:"red",code:"wrong-track",title:"Wrong microphone detected",detail:`Cut ${y.wrongMic.cutId}: detected ${y.wrongMic.detected} instead of expected ${y.wrongMic.expected}.`,timecode:"00:00:00:00"}):typeof y.offsetMs=="number"&&g.push({category:"sync",severity:"red",code:"av-sync-offset",title:`Audio/Video offset (${y.offsetMs>0?"+":""}${y.offsetMs} ms)`,detail:`Measured ${y.offsetSamples??0} samples (${y.offsetMs>0?"late":"early"}) relative to picture.`,timecode:"00:00:00:00"}));let F=e.tracks.map(I=>({id:I.id,name:I.name,kind:I.kind,muted:!!I.muted,trailingGapSec:I.trailingGap?Math.round(H(I.trailingGap)*1e3)/1e3:0,clips:I.clips.map(x=>({id:x.id,name:x.name,startSec:Math.round(H(x.timelineIn)*1e3)/1e3,endSec:Math.round(H(x.timelineOut)*1e3)/1e3,startFrames:pe(x.timelineIn,e.fps),endFrames:pe(x.timelineOut,e.fps),sourceInSec:Math.round(H(x.sourceIn)*1e3)/1e3,sourceOutSec:Math.round(H(x.sourceOut)*1e3)/1e3,speed:x.speed,sourcePath:x.sourcePath,text:x.text,language:x.textStyle?.language,speaker:x.textStyle?.speaker}))}));return{name:e.name,sourceFormat:e.sourceFormat,targetFormat:t,totalFrames:pe(s,e.fps),durationSec:Math.round(H(s)*1e3)/1e3,durationTimecode:oe(s,e.fps),startTimecode:e.startTimecode??(p?"00:00:00;00":"00:00:00:00"),fpsDecimal:l,fpsLabel:`${l} fps (${p?"DF":"NDF"})`,dropFrame:p,resolution:`${e.width}x${e.height}`,trackCount:e.tracks.length,clipCount:tt(e).length,subtitleCount:gt(e).length,markerCount:e.markers.length,assetCount:e.assets.length,tracks:F,assets:e.assets.map(I=>({id:I.id,name:I.name,path:I.path,mediaType:I.mediaType,durationSec:Math.round(H(I.duration)*1e3)/1e3,reelName:I.reelName,missing:!!(I.missing||!I.path?.trim())})),markers:e.markers.map(I=>({id:I.id,name:I.name,note:I.note,timeSec:Math.round(H(I.time)*1e3)/1e3,timecode:oe(I.time,e.fps),color:I.color})),diagnostics:g,syncDiagnosis:y,fidelityReport:i,lintReport:r,fixMarkersCsv:zi(e,g),serializedOutput:n,ir:e}}function qr(e,t){let n=Nn(e,{format:t?.sourceFormat,fileName:t?.fileName}),i=t?.targetFormat?rn(t.targetFormat):"otio",r=bt(n,i),o=xt(n,i,{serialized:r.content,injectDowngradeMarkers:!1}),s=_t(n);return An(n,i,r,o,s,t?.relinkCandidates)}function Yr(e,t){let n=Nn(e,{format:t.sourceFormat,fileName:t.fileName}),i=t.targetFormat?rn(t.targetFormat):"otio",r=bt(n,i),o=xt(n,i,{serialized:r.content,injectDowngradeMarkers:!1}),s=_t(n),l=An(n,i,r,o,s,t.relinkCandidates),p={targetFormat:i,rawContent:e,flattenNests:!!t.flattenNests,splitCaptionLanes:!!t.splitCaptionLanes,fixSync:!!t.fixSync,disambiguateRelink:!!t.disambiguateRelink,allSafe:!!t.allSafe,applyMicSwap:!!t.applyMicSwap,applyRecommendedRelink:!!t.applyRecommendedRelink,relinkCandidates:t.relinkCandidates},g=$n(n,p),y=An(g.repairedIr,i,g.output,g.afterReport,g.afterLint);return{beforeView:l,afterView:y,repair:g,diff:g.diff}}function Jr(e,t,n=[]){let i=(e.name||"timeline").replace(/[^a-zA-Z0-9._-]+/g,"-").replace(/^-+|-+$/g,"")||"timeline";if(t==="markers-csv")return{fileName:`${i}-fix-markers.csv`,mimeType:"text/csv;charset=utf-8",content:zi(e,n)};let r=bt(e,t);if(t==="capcut")return{fileName:"draft_content.json",mimeType:"application/json;charset=utf-8",content:r.content};if(t==="manifest")return{fileName:`${i}.shot-manifest.json`,mimeType:"application/json;charset=utf-8",content:r.content};let o={otio:"application/json;charset=utf-8",fcpxml:"application/xml;charset=utf-8",xmeml:"application/xml;charset=utf-8",capcut:"application/json;charset=utf-8",manifest:"application/json;charset=utf-8",edl:"text/plain;charset=utf-8",srt:"text/plain;charset=utf-8",vtt:"text/vtt;charset=utf-8",ass:"text/plain;charset=utf-8"};return{fileName:`${i}${r.defaultExtension}`,mimeType:o[t]??"text/plain;charset=utf-8",content:r.content}}return Gi(Zr);})();
