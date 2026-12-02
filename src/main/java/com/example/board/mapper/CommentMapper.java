package com.example.board.mapper;

import com.example.board.domain.Comment;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.util.List;

/**
 * comment 테이블과 SQL을 바인딩하기 위한 MyBatis Mapper 인터페이스
 */
@Mapper
public interface CommentMapper {
    //댓글 새로 입력
    void insert(Comment comment);
    //id로 특정 댓글 찾기
    Comment findById(@Param("id") Long id);
    //게시글번호에 달린 모든 댓글
    List<Comment> findByBoardId(@Param("boardId") Long boardId);
    //삭제
    void deleteById(@Param("id") Long id);
}
