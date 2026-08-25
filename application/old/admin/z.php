 <?php include('../connection.php'); ?>
 <script type="text/javascript" language="javascript">
       function CallPrint()
       {         
	  // alert("very bad");                                                                           
         var answer = confirm("Do You Want to Print The Case?");
         if (answer)
         {                                                                          
                 var prtContent = document.getElementById('zoner');                                                                          
                 var WinPrint = window.open('','','left=0,top=0,width=1400,height=800,toolbar=0,scrollbars=0,status=0');
                 WinPrint.document.write(prtContent.innerHTML);                                                                          
                 WinPrint.document.close();                                                                          
                 WinPrint.focus();                                                                          
                 WinPrint.print();                                                                          
         }
         }
</script>

<link href="stylesheet1.css" rel="stylesheet" type="text/css">
<link href="stylesheet.css" rel="stylesheet" type="text/css">

               
                    <?php 
					 $comp=$_POST['recomp'];
					 $ven=$_POST['reven'];
					 $raby=$_POST['rerate'];	
					 $zo=$_POST['zone'];
					 $cont=$_POST['county'];
					 
					 if($raby=='Zone')
					 {
					    
						  $sele5="select * from t_rate_details where f_venid='$ven'";
						  $search_qry5 = mysql_query($sele5);
						  $seres=mysql_fetch_array($search_qry5);
						  $res=$seres['f_rateid'];
							
							$sele7="select * from t_zone_details where f_rateid='$res' and f_zone=$zo";
						    $search_qry7 = mysql_query($sele7);
						     $seres7=mysql_fetch_array($search_qry7);
						    $res7=$seres7['f_zoid'];
						
						 
						 $sele3="select * from t_agri_details where f_zone_id ='$res7' and f_compan_name ='$comp'";
						 $search_qry3 = mysql_query($sele3);
						 $rw=mysql_num_rows($search_qry3);
						 
						 
						 
						if($rw>0)
					    {          
							?>
                    
                                  <table width="80%" border="0" align="center" cellpadding="0" cellspacing="0"  id="zoner"  >
                                  <tr>
                                    <td align="center" valign="top">
                                    <table width="80%" border="0" align="center" cellpadding="0" cellspacing="0" style="border:1px solid #cccccc;">
                                      <tr>
                                        <td height="180" colspan="5" align="center" valign="top" class="formtxt"><img src="images/new_ico/logo_1.jpg" alt="" width="202" height="65" align="center">
                                        <br/>
                                        <span class="formtxt">	1A/1,IST FLOOR,RAM MANSION<br>
			363,PANTHEON ROAD<br>
			NEAR CO OPTEX<br>
			EGMORE CHENNAI-600008<br>
			PH:43508196/45508124<br>
                                        </span><br /></td>
                                      </tr>
                                      <tr>
                                        <td colspan="5" align="center" valign="top" class="formtxt"><hr /></td>
                                      </tr>
                                      <tr>
                                        <td width="10%" height="50" align="center" valign="top" class="formtxt" >&nbsp;</td>
                                        <td width="11%" height="50" align="left" valign="middle" class="formtxt" >Vendor Name</td>
                                        <td width="1%" height="50" align="left" valign="middle" class="formtxt" >:</td>
                                        <td width="23%" align="left" valign="middle" class="tttxl" ></td>
                                        <td height="30" align="center" valign="top" class="formtxt" >&nbsp;</td>
                                      </tr>
                                      <tr>
                                        <td height="50" align="center" valign="top" class="formtxt" >&nbsp;</td>
                                        <td height="50" align="left" valign="middle" class="formtxt" >Rate By </td>
                                        <td height="50" align="left" valign="middle" class="formtxt" >:</td>
                                        <td height="50" align="left" valign="middle" class="tttxl" ><?php echo 'Zone';?></td>
                                        <td height="30" align="center" valign="top" class="formtxt" >&nbsp;</td>
                                      </tr>
                                      <tr>
                                        <td height="50" align="center" valign="top" class="formtxt" style="border-bottom:1px solid #CCCCCC;">&nbsp;</td>
                                        <td height="50" align="left" valign="middle" class="formtxt" style="border-bottom:1px solid #CCCCCC;">Zone</td>
                                        <td height="50" align="left" valign="middle" class="formtxt" style="border-bottom:1px solid #CCCCCC;">:</td>
                                        <td height="50" align="left" valign="middle" class="tttxl" style="border-bottom:1px solid #CCCCCC;"></td>
                                        <td height="30" align="center" valign="top" class="formtxt" style="border-bottom:1px solid #CCCCCC;">&nbsp;</td>
                                      </tr>
                                      <tr>
                                        <td height="70" colspan="4" align="center" valign="top" class="formtxt" style="border-right:1px solid #CCCCCC;">
                                        <table width="58%" border="0" cellspacing="0" cellpadding="0">
                                          <tr>
                                            <td height="30" align="left" valign="middle" class="formtxth">Sl.No</td>
                                            <td align="left" valign="middle" class="formtxth">Country Name</td>
                                          </tr>
                                          <tr><?php
                                          $i=1;
                                                 while($serq3=mysql_fetch_array($search_qry3))
                                                 {
                                                     $coid=$serq3['f_agid'];
                                                ?>	
                                            <td height="30" align="left" valign="middle" class="innerformtxt"><?php echo $i; ?></td>
                                            <td align="left" valign="middle" class="innerformtxt"> <?php echo $coid;?></td>
                                          </tr>
                              <?php 
							          $i++; }
							  ?>
                            </table>
                            <?php }?>                            </td>
                            <td width="55%" height="50" align="center" valign="top" class="formtxt">
                            <table width="83%" border="0" cellspacing="0" cellpadding="0">
                            <?php 
						     	$sele4="select * from t_agre_weit where f_agid='$coid'";
						        $search_qry4 = mysql_query($sele4);
						        $rw2=mysql_num_rows($search_qry4);
								if($rw2>0)
					                { 
						 
							?>
                              <tr>
                                <td height="30" align="left" valign="middle" class="formtxth">Sl.No</td>
                                <td align="left" valign="middle" class="formtxth">Stuff</td>
                                <td align="left" valign="middle" class="formtxth">Weight</td>
                                <td align="left" valign="middle" class="formtxth">Price</td>
                              </tr>
                              <tr>
							  <?php
							           $i=1;
                                     while($serq4=mysql_fetch_array($search_qry4))
									 {
						                 $pac=$serq4['f_package'];
										 $wt=$serq4['f_weit'];
										 $rt=$serq4['f_rate'];
									?>	
                              
                                <td height="30" align="left" valign="middle" class="innerformtxt"><?php echo $i;?></td>
                                <td align="left" valign="middle" class="innerformtxt"><?php echo $pac;?></td>
                                <td align="left" valign="middle" class="innerformtxt"><?php echo $wt;?></td>
                                <td align="left" valign="middle" class="innerformtxt"><?php echo $rt;?></td>
                              </tr>
                              <?php $i++;}?>
                            </table>
                            <?php }?></td>
                          </tr>
                          </table>                          </td>
                                  </tr>
                      <tr>
                        <td height="30" align="center" valign="top"></td>
                      </tr>
                      
                    </table>
                    <?php
                        
						} /*if isset search*/
                        ?>
                        <?php 
					if($raby=='Special')
					 {
					    
						$sele5="select * from t_vendor_details where f_vendor_id='$ven'";
						 $search_qry5 = mysql_query($sele5);
						  $seres=mysql_fetch_array($search_qry5);
						    $res=$seres['f_vendor'];
						
						 $sele5="select * from t_country where f_counid='$cont'";
						 $search_qry5 = mysql_query($sele5);
						 $rw5=mysql_num_rows($search_qry5);
								if($rw5>0)
					                {   
						       
							?>
                      <table width="80%" border="0" align="center" cellpadding="0" cellspacing="0"  id="zoner"  >
                      <tr>
                        <td align="center" valign="top">
                        <table width="80%" border="0" align="center" cellpadding="0" cellspacing="0" style="border:1px solid #cccccc;">
                          <tr>
                            <td height="180" colspan="5" align="center" valign="top" class="formtxt"><img src="images/new_ico/logo_1.jpg" alt="" width="202" height="65" align="center">
                            <br/>
                            <span class="formtxt">	1A/1,IST FLOOR,RAM MANSION<br>
			363,PANTHEON ROAD<br>
			NEAR CO OPTEX<br>
			EGMORE CHENNAI-600008<br>
			PH:43508196/45508124<br>
                            </span>                            </td>
                          </tr>
                          <tr>
                            <td colspan="5" align="center" valign="top" class="formtxt"><hr /></td>
                          </tr>
                          <tr>
                            <td width="11%" height="50" align="left" valign="middle" class="formtxt" >&nbsp;</td>
                            <td width="13%" align="left" valign="middle" class="formtxt" >Vendor Name</td>
                            <td width="1%" align="left" valign="middle" class="formtxt" >:</td>
                            <td width="20%" align="left" valign="middle" class="formtxt" ><span class="tttxl"><?php echo $res;?></span></td>
                            <td height="50" align="left" valign="middle" class="formtxt" >&nbsp;</td>
                          </tr>
                          <tr>
                            <td height="50" align="left" valign="middle" class="formtxt" style="border-bottom:1px solid #CCCCCC;">&nbsp;</td>
                            <td height="50" align="left" valign="middle" class="formtxt" style="border-bottom:1px solid #CCCCCC;">Rate By</td>
                            <td height="50" align="left" valign="middle" class="formtxt" style="border-bottom:1px solid #CCCCCC;">:</td>
                            <td height="50" align="left" valign="middle" class="formtxt" style="border-bottom:1px solid #CCCCCC;"><span class="tttxl"><?php echo 'Special';?></span></td>
                            <td height="50" align="left" valign="middle" class="formtxt" style="border-bottom:1px solid #CCCCCC;">&nbsp;</td>
                          </tr>
                          <tr>
                            <td height="70" colspan="4" align="center" valign="top" class="formtxt" style="border-right:1px solid #CCCCCC;">
                            <table width="58%" border="0" cellspacing="0" cellpadding="0">
                              <tr>
                                <td height="30" align="left" valign="middle" class="formtxth">Sl.No</td>
                                <td align="left" valign="middle" class="formtxth">Country Name</td>
                              </tr>
                              <tr><?php 
							  
								  $serq5=mysql_fetch_array($search_qry5);
								  $conn=$serq5['f_country'];  
							  ?> 
                                <td height="30" class="innerformtxt">1</td>
                                <td class="innerformtxt"> <?php echo $conn;?></td>
                              </tr>
                              </table>
                            <?php
							           }
							?>                            </td>
                            <td width="55%" height="50" align="center" valign="top" class="formtxt">
                            <table width="83%" border="0" cellspacing="0" cellpadding="0">
                            <?php 
						     	$sele7="select * from t_country_price where f_con_id='$cont'";
						        $search_qry7 = mysql_query($sele7);
						        $rw7=mysql_num_rows($search_qry7);
								if($rw7>0)
					                { 
						 
							?>
                              <tr>
                                <td height="30" align="left" valign="middle" class="formtxth">Sl.No</td>
                                <td align="left" valign="middle" class="formtxth">Stuff</td>
                                <td align="left" valign="middle" class="formtxth">Weight</td>
                                <td align="left" valign="middle" class="formtxth">Price</td>
                              </tr>
                              <tr>
							  <?php
							          $j=1;
                                     while($serq7=mysql_fetch_array($search_qry7))
									 {
						                 $pacc=$serq7['f_packtyp'];
										 $wtt=$serq7['f_weight'];
										 $rtt=$serq7['f_rate'];
									?>
                              
                                <td height="30" align="left" valign="middle" class="innerformtxt"><?php echo $j;?></td>
                                <td align="left" valign="middle" class="innerformtxt"><?php echo $pacc;?></td>
                                <td align="left" valign="middle" class="innerformtxt"><?php echo $wtt;?></td>
                                <td align="left" valign="middle" class="innerformtxt"><?php echo $rtt;?></td>
                              </tr>
                              <?php $j++;}?>
                            </table>
                            <?php }?></td>
                          </tr>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td height="30" align="center" valign="top"></td>
                      </tr>
                      
                    </table>
                    <?php
                        
						} /*if isset search*/
                        ?>
</td>
<tr>
    <td width="100%" height="30" align="center" valign="middle">&nbsp;</td>
  </tr>
       <tr>
    <td height="30" align="center" valign="middle">&nbsp;</td>
  </tr>
       <tr>
         <td height="30" align="center" valign="middle"><p>
           <input type="submit" name="print" id="print2" value="Print" onClick="CallPrint();" />
           <input type="submit" name="back" id="back" value="Back" onClick="javascript: history.go(-1)" />
         </p>
         </td>
       </tr>      
     
            