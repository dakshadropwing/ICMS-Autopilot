<!DOCTYPE html>
<html>
    <head>
	
<style>
.fl_none{
  float: none;
  margin: 0px auto;
}
.dhl_title{
  color:#333;
  text-align: center;
  padding:25px 0px 15px 0px;
  font-size: 20px;
}
.dhl_bg{
    margin: 20px 0px 40px 0px;
    border: 1px solid #ccc;
    border-radius: 3px;
    min-height: 350px;
}
.dhl_searchform ul{
  margin: 0px;
  padding:20px;
}
.dhl_searchform ul li{
  list-style: none;
  margin-bottom: 15px;
}
.dhl_searchform ul li label{
  font-size: 14px;
  color: #666;
  font-weight: 400;
}
.dhl_searchform ul li input[type="text"],
.dhl_searchform ul li select{
  padding: 5px 10px;
  border:1px solid #ccc;
  border-radius: 3px;
  width: 100%;
}
.pad_0{
  padding: 0px;
}
.dhl_searchform button{
  background: #4285F4;
  color: #fff;
  box-shadow: 0 2px 5px 0 rgba(0, 0, 0, 0.16), 0 2px 10px 0 rgba(0, 0, 0, 0.12);
  border:1px solid #4285F4;
  border-radius: 2px;
  float: right;
  padding: 6px 12px;
  font-size: 13px;
  line-height: 1.42857143;
  font-weight: 400;
  text-align: center;
  vertical-align: middle;
}
.table_style{
  float: none;
  margin: 0px auto;
  border:1px solid #EDECEC;
}
#show_table{
  margin-bottom: 100px;
}
.table_style tr th{
  background: #EDECEC;
  padding:12px 15px;
  font-weight: normal;
  font-size: 14px;
  text-align: left;
}
.table_style tr{
  border-bottom: 1px solid #ccc;
}
.table_style tr td{
  font-size: 14px;
  color: #333;
  opacity: 0.7;
  padding: 11px 15px;
}
.opaci_1{
  opacity: 1 !important;
}
.table_style .action_btn span{
  cursor: pointer;
  color: #fff;
  font-size: 14px;
  padding:5px 10px;
  border-radius: 3px;
}
.edit_bn{
  background: #4285F4;
}
.delete_bn{
  background: #F44336;
}
</style>
 
	</head>
	
	<body>
	 <div class="container dhl_container"><!--container-->
        

          <div class="col-md-6 pad_0 fl_none"><!--fl_none-->

            <div class="dhl_bg" style="min-height:auto;"><!--dhl_bg-->
                <div class="dhl_title">
                  Search
                </div>
                 <form method="post" class="dhl_searchform" action="test.php">
  <ul>
     <li>
           <div class="col-md-4 pad_0">
             <label for="awbno">Enter your tracking No:</label>
           </div>
           <div class="col-md-8 pad_0">
             <input type="text" name="awb" class="txt_box" required="">
           </div>
           <div class="clearfix"></div>
     </li>
      <li>
         
          <div class="col-md-8 pad_0">
            <button type="submit" class="dhl_submit">
              <span class=""></span>
              <span class="">Submit</span>
            </button>
          </div>
          <div class="clearfix"></div>
     </li>
     <div class="clearfix"></div>

  </ul>
</form>
            </div><!--end dhl_bg-->
	</div></div>
	</body>
	</html>