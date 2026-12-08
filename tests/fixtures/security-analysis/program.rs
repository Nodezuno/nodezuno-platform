pub fn parse_amount(input: &str) -> u64 {
    input.parse::<u64>().unwrap()
}

pub fn load_word(bytes: &[u8]) -> u32 {
    unsafe { *(bytes.as_ptr() as *const u32) }
}

pub fn read_config(input: &str) -> String {
    input.parse::<String>().expect("valid configuration")
}
