package com.example.board.exception;

public class BoardNotFoundException extends RuntimeException{
    //런타임 예외를 상속받아 커스텀 예외를 만듬
    public BoardNotFoundException(Long id) {
        super("게시글을 찾을 수 없습니다. id =" +id);
    }
}
