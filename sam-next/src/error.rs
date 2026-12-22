use std::fmt;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SamErrorCode {
    /// Failed to parse phoneme input string
    Parse,
    /// Input was empty or produced no output
    EmptyInput,
    /// Unexpected internal error
    Unknown,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SamError {
    pub code: SamErrorCode,
    pub position: Option<usize>,
    pub message: String,
}

impl SamError {
    pub fn parse(position: usize, message: impl Into<String>) -> Self {
        Self {
            code: SamErrorCode::Parse,
            position: Some(position),
            message: message.into(),
        }
    }

    pub fn empty_input() -> Self {
        Self {
            code: SamErrorCode::EmptyInput,
            position: None,
            message: "Input produced no phonemes or audio".to_string(),
        }
    }

    pub fn unknown(message: impl Into<String>) -> Self {
        Self {
            code: SamErrorCode::Unknown,
            position: None,
            message: message.into(),
        }
    }
}

impl fmt::Display for SamError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self.position {
            Some(pos) => write!(f, "{:?} error at position {}: {}", self.code, pos, self.message),
            None => write!(f, "{:?} error: {}", self.code, self.message),
        }
    }
}

impl std::error::Error for SamError {}
